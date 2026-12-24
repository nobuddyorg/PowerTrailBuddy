// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as store from './data/store';
import {
  memoryIdb,
  storedValue,
  storeValue,
} from './data/memoryIdb.test-support';
import { makeCaches } from './lib/ui-logic/ui.test-support';
import { useAppState } from './useAppState';
import { useWalkingDistances } from './useWalkingDistances';

vi.mock('idb-keyval', () => import('./data/memoryIdb.test-support'));

/** The signal of every request to the router; none is answered. */
let sent: AbortSignal[];

/** The app's data and its route check, as App joins them. */
function renderWindow() {
  return renderHook(() => {
    const app = useAppState();
    const { check } = useWalkingDistances({
      caches: app.caches,
      settings: app.settings,
      locallyFound: app.locallyFound,
      maxWalkMinutes: Infinity,
      enabled: app.preferences.walkingRoutes,
      paused: false,
    });
    return { app, check };
  }).result;
}

async function openWindow() {
  const opened = renderWindow();
  await waitFor(() => expect(opened.current.app.ready).toBe(true));
  return opened;
}

const routesOn = (opened: ReturnType<typeof renderWindow>) =>
  opened.current.app.preferences.walkingRoutes;

/** Holds back what a store function answers, in every window, until it is released. */
function hold(name: 'loadCaches' | 'loadIgnored') {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const load = store[name] as () => Promise<never>;
  const spy = vi.spyOn(store, name).mockImplementation(async () => {
    const stored = await load();
    await held;
    return stored;
  });
  return { spy, release: () => release() };
}

/** Long enough for a message to arrive that must change nothing. */
const letMessagesArrive = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

beforeEach(() => {
  memoryIdb.reset();
  window.history.replaceState(null, '', '/');
  storeValue('caches', makeCaches(12, 'GCAPP'));
  storeValue('preferences', { walkingRoutes: true });
  sent = [];
  vi.stubGlobal(
    'fetch',
    (_url: string, { signal }: { signal: AbortSignal }) => {
      sent.push(signal);
      return new Promise(() => {});
    },
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('walking routes in a window nobody looks at', () => {
  it.each([
    [
      'turned off in another one',
      (first: ReturnType<typeof renderWindow>) =>
        first.current.app.setPreferences({ walkingRoutes: false }),
    ],
    [
      'withdrawn by Clear all data in another one',
      (first: ReturnType<typeof renderWindow>) => first.current.app.clearData(),
    ],
  ])('%s stop, and drop the request in flight', async (_, turnOff) => {
    const first = await openWindow();
    const second = await openWindow();
    await waitFor(() => expect(sent).toHaveLength(2));

    await act(async () => turnOff(first));

    await waitFor(() => expect(routesOn(second)).toBe(false));
    expect(second.current.check.status).toBe('off');
    expect(sent.map((signal) => signal.aborted)).toEqual([true, true]);
  });

  it('stop also when this one had a write refused', async () => {
    const first = await openWindow();
    const second = await openWindow();
    memoryIdb.refuseWrites = true;
    await act(async () => second.current.app.markFound('GCAPP1'));
    memoryIdb.refuseWrites = false;

    await act(async () =>
      first.current.app.setPreferences({ walkingRoutes: false }),
    );

    await waitFor(() => expect(routesOn(second)).toBe(false));
    expect(second.current.app.locallyFound).toEqual(new Set(['GCAPP1']));
  });

  it('stop also when turned off while this one was still loading', async () => {
    const first = await openWindow();
    const { release } = hold('loadCaches');
    const second = renderWindow();
    await act(async () =>
      first.current.app.setPreferences({ walkingRoutes: false }),
    );
    release();
    await waitFor(() => expect(second.current.app.ready).toBe(true));
    await waitFor(() => expect(routesOn(second)).toBe(false));
  });

  it('stop also when the other one cleared all data while still loading', async () => {
    const second = await openWindow();
    const { release } = hold('loadCaches');
    const first = renderWindow();
    await act(() => first.current.app.clearData());
    await waitFor(() => expect(routesOn(second)).toBe(false));
    await act(async () => release());
  });

  it('stay off when this one was just reading that they were on', async () => {
    storeValue('preferences', { walkingRoutes: false });
    const first = await openWindow();
    const second = await openWindow();
    await act(async () =>
      first.current.app.setPreferences({ walkingRoutes: true }),
    );
    // Looked at again, it has read "on" and is still busy with the marks.
    const { spy, release } = hold('loadIgnored');
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(spy).toHaveBeenCalled();
    await act(async () =>
      first.current.app.setPreferences({ walkingRoutes: false }),
    );
    await letMessagesArrive();
    await act(async () => release());
    await letMessagesArrive();
    expect(routesOn(second)).toBe(false);
  });

  it('are never turned on from another one, whatever it tells', async () => {
    storeValue('preferences', { walkingRoutes: false });
    const first = await openWindow();
    const second = await openWindow();
    await act(async () =>
      first.current.app.setPreferences({ walkingRoutes: true }),
    );
    const line = new BroadcastChannel('powertrailbuddy');
    line.postMessage(null);
    await letMessagesArrive();
    line.close();
    expect(routesOn(second)).toBe(false);
  });

  it('stay on when turned on here while the other choice is read', async () => {
    const first = await openWindow();
    const second = await openWindow();
    const loadPreferences = store.loadPreferences;
    const reading = vi
      .spyOn(store, 'loadPreferences')
      .mockImplementationOnce(async () => {
        const stored = await loadPreferences();
        second.current.app.setPreferences({ walkingRoutes: true });
        return stored;
      });
    await act(async () =>
      first.current.app.setPreferences({ walkingRoutes: false }),
    );
    await waitFor(() => expect(reading).toHaveBeenCalledTimes(2));
    await letMessagesArrive();
    expect(routesOn(second)).toBe(true);
    expect(storedValue('preferences')).toMatchObject({ walkingRoutes: true });
  });

  it('say so when the stored choice cannot be read', async () => {
    const first = await openWindow();
    const second = await openWindow();
    vi.spyOn(store, 'loadPreferences').mockRejectedValue(new Error('broken'));
    await act(async () =>
      first.current.app.setPreferences({ walkingRoutes: false }),
    );
    await waitFor(() => expect(second.current.app.error).toBe('load-failed'));
  });
});
