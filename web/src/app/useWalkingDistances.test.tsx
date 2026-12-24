// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadWalkingDistances } from './data/store';
import type { Geocache } from './lib/geocache/types';
import { MAX_REQUESTS, RoutingError } from './lib/routing/requestPolicy';
import { DEFAULT_TRAIL_SETTINGS } from './lib/trails/types';
import { pairKey } from './lib/trails/walkingDistances';
import { makeCaches } from './lib/ui-logic/ui.test-support';
import {
  memoryIdb,
  storedValue,
  storeValue,
} from './data/memoryIdb.test-support';
import { useWalkingDistances } from './useWalkingDistances';

vi.mock('idb-keyval', () => import('./data/memoryIdb.test-support'));

const router = vi.hoisted(() => ({
  fetch:
    vi.fn<
      (
        caches: readonly Geocache[],
        signal: AbortSignal,
      ) => Promise<[string, number][]>
    >(),
}));
vi.mock('./data/walkingRoutes', () => ({
  fetchWalkingDistances: router.fetch,
}));

/** Every pair among the caches at the same walking distance, as the router would answer. */
function answerFor(
  caches: readonly Geocache[],
  meters = 120,
): [string, number][] {
  return caches.flatMap((cache, index) =>
    caches
      .slice(index + 1)
      .map((other): [string, number] => [pairKey(cache, other), meters]),
  );
}

const SETTINGS = { ...DEFAULT_TRAIL_SETTINGS, minCaches: 3 };
const CACHES = makeCaches(4, 'GCROUTE');
// Together more caches than one request holds.
const TWO_REQUESTS = [
  ...CACHES,
  ...makeCaches(48, 'GCFAR').map((cache) => ({
    ...cache,
    latitude: cache.latitude + 1,
  })),
];
const nothingFound = new Set<string>();

// The second request waits out the one-second gap; a fake clock passes it at once.
const FAKE_CLOCK: Parameters<typeof vi.useFakeTimers>[0] = {
  toFake: ['setTimeout', 'clearTimeout', 'performance'],
};

/** Passes time in short steps, each its own act, so every answer renders before the next timer. */
async function elapse(milliseconds: number) {
  for (let passed = 0; passed < milliseconds; passed += 100) {
    await act(() => vi.advanceTimersByTimeAsync(100));
  }
}

/** The status of every render, the ones too short to see included. */
const rendered: string[] = [];

interface RouteProps {
  enabled: boolean;
  caches: readonly Geocache[];
  paused?: boolean;
}

function renderRoutes(enabled = true, caches: readonly Geocache[] = CACHES) {
  const initialProps: RouteProps = { enabled, caches };
  return renderHook(
    (props: RouteProps) => {
      const routes = useWalkingDistances({
        caches: props.caches,
        settings: SETTINGS,
        locallyFound: nothingFound,
        maxWalkMinutes: Infinity,
        enabled: props.enabled,
        paused: props.paused ?? false,
      });
      rendered.push(routes.check.status);
      return routes;
    },
    { initialProps },
  );
}

/** Switches the browser's network state, with the event it sends. */
function goOnline(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
  });
}

beforeEach(() => {
  memoryIdb.reset();
  router.fetch
    .mockReset()
    .mockImplementation((caches) => Promise.resolve(answerFor(caches)));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useWalkingDistances', () => {
  it('asks nothing and routes nothing while off, even with distances stored', async () => {
    storeValue('path-walking-distances', new Map(answerFor(CACHES)));
    const { result } = renderRoutes(false);
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(router.fetch).not.toHaveBeenCalled();
    expect(result.current.check).toEqual({ status: 'off' });
    expect(result.current.walkingDistances.size).toBe(0);
  });

  it('routes the trail caches once on, then keeps the answer', async () => {
    const { result } = renderRoutes();
    await waitFor(() =>
      expect(result.current.check).toEqual({ status: 'done' }),
    );
    expect(router.fetch).toHaveBeenCalledTimes(1);
    expect(
      router.fetch.mock.calls[0][0].map((cache) => cache.code).sort(),
    ).toEqual(['GCROUTE1', 'GCROUTE2', 'GCROUTE3', 'GCROUTE4']);
    expect(result.current.walkingDistances).toEqual(
      new Map(answerFor(router.fetch.mock.calls[0][0])),
    );
    await waitFor(async () =>
      expect(await loadWalkingDistances()).toEqual(
        result.current.walkingDistances,
      ),
    );
  });

  it('says it is checking, and how many requests are left, while it waits for an answer', async () => {
    router.fetch.mockImplementation(() => new Promise(() => {}));
    const { result } = renderRoutes();
    await waitFor(() => expect(router.fetch).toHaveBeenCalled());
    expect(result.current.check).toEqual({ status: 'checking', remaining: 1 });
  });

  it('asks nothing for pairs routed in an earlier session', async () => {
    storeValue('path-walking-distances', new Map(answerFor(CACHES)));
    const { result } = renderRoutes();
    await waitFor(() =>
      expect(result.current.check).toEqual({ status: 'done' }),
    );
    expect(router.fetch).not.toHaveBeenCalled();
    expect(result.current.walkingDistances.size).toBe(6);
  });

  it('waits a second between requests', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const startedAt: number[] = [];
    router.fetch.mockImplementation((caches) => {
      startedAt.push(performance.now());
      return Promise.resolve(answerFor(caches));
    });
    const { result } = renderRoutes(true, TWO_REQUESTS);
    await elapse(3000);
    expect(result.current.check).toEqual({ status: 'done' });
    expect(startedAt).toHaveLength(2);
    expect(startedAt[1] - startedAt[0]).toBeGreaterThanOrEqual(1000);
  });

  it('reports a failed request, and tries again when turned off and on', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    router.fetch.mockRejectedValueOnce(new Error('Routing server: 503'));
    const { result, rerender } = renderRoutes();
    await elapse(500);
    expect(result.current.check).toEqual({ status: 'failed' });
    expect(result.current.walkingDistances.size).toBe(0);
    rerender({ enabled: false, caches: CACHES });
    expect(result.current.check).toEqual({ status: 'off' });
    rerender({ enabled: true, caches: CACHES });
    await elapse(1500);
    expect(result.current.check).toEqual({ status: 'done' });
  });

  it('sends a request once though its caches come again as a new list, and uses its answer', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    let answer: (entries: [string, number][]) => void = () => {};
    router.fetch.mockImplementationOnce(
      () => new Promise((resolve) => (answer = resolve)),
    );
    const { result, rerender } = renderRoutes();
    await elapse(500);
    expect(router.fetch).toHaveBeenCalledTimes(1);
    rerender({ enabled: true, caches: [...CACHES] });
    await elapse(1500);
    expect(router.fetch).toHaveBeenCalledTimes(1);
    expect(router.fetch.mock.calls[0][1].aborted).toBe(false);

    await act(async () => answer(answerFor(CACHES)));
    await elapse(500);
    expect(result.current.check).toEqual({ status: 'done' });
    expect(router.fetch).toHaveBeenCalledTimes(1);
  });

  it('keeps a request it sent when the caches change, and asks for the rest after its answer', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    let answer: (entries: [string, number][]) => void = () => {};
    router.fetch.mockImplementationOnce(
      () => new Promise((resolve) => (answer = resolve)),
    );
    const { result, rerender } = renderRoutes();
    await elapse(500);
    expect(router.fetch).toHaveBeenCalledTimes(1);
    const moved = { ...CACHES[3], code: 'GCROUTE9' };
    rerender({ enabled: true, caches: [...CACHES.slice(0, 3), moved] });
    await elapse(1500);
    expect(router.fetch).toHaveBeenCalledTimes(1);

    await act(async () => answer(answerFor(CACHES)));
    await elapse(1500);
    expect(result.current.check).toEqual({ status: 'done' });
    expect(router.fetch).toHaveBeenCalledTimes(2);
    expect(
      result.current.walkingDistances.get(pairKey(CACHES[0], CACHES[1])),
    ).toBe(120);
  });

  it('drops a request when turned off, without counting it a failure', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    router.fetch.mockImplementationOnce(
      (_caches, signal) =>
        new Promise((_resolve, reject) =>
          signal.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          ),
        ),
    );
    const { result, rerender } = renderRoutes();
    await elapse(500);
    expect(router.fetch).toHaveBeenCalledTimes(1);
    rerender({ enabled: false, caches: CACHES });
    expect(router.fetch.mock.calls[0][1].aborted).toBe(true);
    rerender({ enabled: true, caches: CACHES });
    await elapse(1500);
    expect(result.current.check).toEqual({ status: 'done' });
  });

  it.each([
    ['read', 'refuseReads'],
    ['written', 'refuseWrites'],
  ] as const)(
    'checks everything though storage cannot be %s, then says so',
    async (_what, refusal) => {
      vi.useFakeTimers(FAKE_CLOCK);
      memoryIdb[refusal] = true;
      const { result, rerender } = renderRoutes(true, TWO_REQUESTS);
      await elapse(500);
      expect(result.current.check).toEqual({
        status: 'checking',
        remaining: 1,
      });
      await elapse(1500);
      expect(router.fetch).toHaveBeenCalledTimes(2);
      expect(result.current.check).toEqual({ status: 'unsaved' });
      expect(result.current.walkingDistances.size).toBeGreaterThan(0);

      rerender({ enabled: false, caches: TWO_REQUESTS });
      rerender({ enabled: true, caches: TWO_REQUESTS });
      await elapse(100);
      expect(result.current.check).toEqual({ status: 'done' });
      expect(router.fetch).toHaveBeenCalledTimes(2);
    },
  );

  it('drops the distances of an older build at the start, routes on or off', async () => {
    storeValue('walking-distances', new Map(answerFor(CACHES)));
    const { result } = renderRoutes(false);
    await waitFor(() =>
      expect(storedValue('walking-distances')).toBeUndefined(),
    );
    expect(result.current.check).toEqual({ status: 'off' });
  });

  it('routes as usual where the distances of an older build cannot be dropped', async () => {
    storeValue('path-walking-distances', new Map(answerFor(CACHES)));
    memoryIdb.refuseWrites = true;
    const { result } = renderRoutes();
    await waitFor(() =>
      expect(result.current.check).toEqual({ status: 'done' }),
    );
    expect(result.current.walkingDistances.size).toBe(6);
  });

  it('does nothing with storage that answers after it is gone', async () => {
    storeValue('path-walking-distances', new Map(answerFor(CACHES)));
    renderRoutes().unmount();
    memoryIdb.refuseReads = true;
    renderRoutes().unmount();
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(router.fetch).not.toHaveBeenCalled();
  });

  it(`stops after ${MAX_REQUESTS} requests in one visit`, async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    // More links than a visit may send requests, and each answer routes one of them.
    const caches = makeCaches(MAX_REQUESTS, 'GCCAP');
    router.fetch.mockImplementation((asked) =>
      Promise.resolve(answerFor(asked.slice(0, 2))),
    );
    const { result } = renderRoutes(true, caches);
    for (let second = 0; second <= MAX_REQUESTS + 5; second++) {
      await act(() => vi.advanceTimersByTimeAsync(1000));
    }
    expect(router.fetch).toHaveBeenCalledTimes(MAX_REQUESTS);
    expect(result.current.check).toEqual({ status: 'limited' });
  }, 30_000);

  it('forgets every routed pair on a clear, and stores none of them again, whatever is in flight', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const later = makeCaches(4, 'GCLATER').map((cache) => ({
      ...cache,
      latitude: cache.latitude + 1,
    }));
    const { result, rerender } = renderRoutes();
    await elapse(500);
    expect(result.current.check).toEqual({ status: 'done' });
    let answer = () => {};
    router.fetch.mockImplementationOnce(
      (caches) =>
        new Promise((resolve) => {
          answer = () => resolve(answerFor(caches));
        }),
    );
    rerender({ enabled: true, caches: [...CACHES, ...later] });
    await elapse(1500);
    expect(router.fetch).toHaveBeenCalledTimes(2);

    // As Clear all data does: forget, empty the store, then the caches.
    act(() => result.current.clear());
    memoryIdb.values.clear();
    rerender({ enabled: true, caches: [] });
    await act(async () => answer());
    expect(router.fetch.mock.calls[1][1].aborted).toBe(true);
    expect(result.current.walkingDistances.size).toBe(0);
    expect(await loadWalkingDistances()).toEqual(new Map());

    rerender({ enabled: true, caches: later });
    await elapse(1500);
    expect(result.current.check).toEqual({ status: 'done' });
    expect(await loadWalkingDistances()).toEqual(
      new Map(answerFor(router.fetch.mock.calls[2][0])),
    );
  });

  it('asks again after a clear that left the caches in place, as a failed Clear all data does', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    router.fetch.mockImplementationOnce(() => new Promise(() => {}));
    const { result } = renderRoutes();
    await elapse(500);
    expect(router.fetch).toHaveBeenCalledTimes(1);

    act(() => result.current.clear());

    await elapse(1500);
    expect(router.fetch).toHaveBeenCalledTimes(2);
    expect(router.fetch.mock.calls[1][0]).toEqual(
      router.fetch.mock.calls[0][0],
    );
    expect(result.current.check).toEqual({ status: 'done' });
  });

  it('drops a request sent after a clear when turned off, as the one before it', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    router.fetch.mockImplementation(() => new Promise(() => {}));
    const { result, rerender } = renderRoutes();
    await elapse(500);
    act(() => result.current.clear());
    await elapse(1500);
    expect(router.fetch).toHaveBeenCalledTimes(2);
    expect(router.fetch.mock.calls[1][1].aborted).toBe(false);

    rerender({ enabled: false, caches: CACHES });
    expect(router.fetch.mock.calls[1][1].aborted).toBe(true);
  });

  it('drops stored pairs that a clear overtakes on their way in', async () => {
    storeValue('path-walking-distances', new Map(answerFor(CACHES)));
    const { result } = renderRoutes();
    act(() => result.current.clear());
    await waitFor(() =>
      expect(result.current.check).toEqual({ status: 'done' }),
    );
    expect(router.fetch).toHaveBeenCalledTimes(1);
    expect(result.current.walkingDistances).toEqual(
      new Map(answerFor(router.fetch.mock.calls[0][0])),
    );
  });
});

describe('useWalkingDistances while paused', () => {
  const inFlight = () => {
    let answer = () => {};
    router.fetch.mockImplementationOnce(
      (caches) =>
        new Promise((resolve) => {
          answer = () => resolve(answerFor(caches));
        }),
    );
    return { answer: () => act(async () => answer()) };
  };

  beforeEach(() => {
    vi.useFakeTimers(FAKE_CLOCK);
  });

  it('asks for nothing, whatever changes, and goes on after it, never "done" before', async () => {
    const { result, rerender } = renderRoutes();
    await elapse(500);
    expect(router.fetch).toHaveBeenCalledTimes(1);
    expect(result.current.check).toEqual({ status: 'done' });

    rerender({ enabled: true, caches: TWO_REQUESTS, paused: true });
    await elapse(3000);
    expect(router.fetch).toHaveBeenCalledTimes(1);
    expect(result.current.walkingDistances.size).toBe(6);
    expect(result.current.check).toEqual({ status: 'off' });

    router.fetch.mockImplementation(() => new Promise(() => {}));
    rendered.length = 0;
    rerender({ enabled: true, caches: TWO_REQUESTS });
    await elapse(200);
    expect(new Set(rendered)).toEqual(new Set(['off', 'checking']));
    expect(router.fetch).toHaveBeenCalledTimes(2);
  });

  it('sends nothing that was only waiting for its second', async () => {
    const { rerender } = renderRoutes(true, TWO_REQUESTS);
    await elapse(500);
    expect(router.fetch).toHaveBeenCalledTimes(1);
    rerender({ enabled: true, caches: TWO_REQUESTS, paused: true });
    await elapse(3000);
    expect(router.fetch).toHaveBeenCalledTimes(1);
  });

  it('keeps an answer that was on its way', async () => {
    const request = inFlight();
    const { result, rerender } = renderRoutes();
    await elapse(500);
    rerender({ enabled: true, caches: CACHES, paused: true });
    await request.answer();

    expect(router.fetch.mock.calls[0][1].aborted).toBe(false);
    expect(result.current.walkingDistances.size).toBe(6);
    expect(await loadWalkingDistances()).toEqual(
      result.current.walkingDistances,
    );
  });
});

describe('useWalkingDistances after a failure', () => {
  const down = () => Promise.reject(new Error('Routing server: 503'));
  let sentAt: number[];

  /** How long after the request before each one went. */
  const gaps = () => sentAt.slice(1).map((time, index) => time - sentAt[index]);

  beforeEach(() => {
    vi.useFakeTimers(FAKE_CLOCK);
    sentAt = [];
  });

  function answerWith(answer: typeof router.fetch) {
    router.fetch.mockImplementation((caches, signal) => {
      sentAt.push(performance.now());
      return answer(caches, signal);
    });
  }

  it('asks the same again after five seconds, and goes on once it is answered', async () => {
    answerWith(
      vi.fn((caches: readonly Geocache[]) =>
        sentAt.length === 1 ? down() : Promise.resolve(answerFor(caches)),
      ),
    );
    const { result } = renderRoutes(true, TWO_REQUESTS);
    await elapse(4500);
    expect(sentAt).toHaveLength(1);
    expect(result.current.check).toEqual({ status: 'failed' });

    await elapse(1000);
    expect(sentAt).toHaveLength(2);
    expect(router.fetch.mock.calls[1][0]).toEqual(
      router.fetch.mock.calls[0][0],
    );
    expect(result.current.check).toEqual({ status: 'checking', remaining: 1 });

    await elapse(1500);
    expect(result.current.check).toEqual({ status: 'done' });
    expect(gaps()[0]).toBeGreaterThanOrEqual(5000);
    expect(gaps()[1]).toBeLessThan(2000);
  });

  it('is done again once the caches it failed for are gone', async () => {
    const { result, rerender } = renderRoutes();
    await elapse(500);
    answerWith(vi.fn(down));
    rerender({ enabled: true, caches: TWO_REQUESTS });
    await elapse(1500);
    expect(result.current.check).toEqual({ status: 'failed' });

    rerender({ enabled: true, caches: CACHES });
    await elapse(200);
    expect(result.current.check).toEqual({ status: 'done' });
  });

  it('waits longer after each failure, and gives up after four', async () => {
    answerWith(vi.fn(down));
    const { result } = renderRoutes();
    await elapse(300_000);
    expect(sentAt).toHaveLength(4);
    [5000, 20_000, 80_000].forEach((wait, index) => {
      expect(gaps()[index]).toBeGreaterThanOrEqual(wait);
      expect(gaps()[index]).toBeLessThan(wait + 1000);
    });
    expect(result.current.check).toEqual({ status: 'failed' });
  }, 30_000);

  it('starts again once the connection is back, for nothing the browser does while it is gone', async () => {
    answerWith(vi.fn(down));
    const { result } = renderRoutes();
    await elapse(500);
    goOnline(false);
    await elapse(500);
    expect(sentAt).toHaveLength(1);
    expect(result.current.check).toEqual({ status: 'failed' });

    router.fetch.mockImplementation((caches) =>
      Promise.resolve(answerFor(caches)),
    );
    goOnline(true);
    await elapse(500);
    expect(router.fetch).toHaveBeenCalledTimes(2);
    expect(result.current.check).toEqual({ status: 'done' });
  });

  it('waits as long as the server asks, even turned off and on', async () => {
    answerWith(vi.fn(() => Promise.reject(new RoutingError(429, 60_000))));
    const { rerender } = renderRoutes();
    await elapse(500);
    rerender({ enabled: false, caches: CACHES });
    rerender({ enabled: true, caches: CACHES });
    await elapse(58_000);
    expect(sentAt).toHaveLength(1);
    await elapse(2500);
    expect(sentAt).toHaveLength(2);
    expect(gaps()[0]).toBeGreaterThanOrEqual(60_000);
  });

  it('sends no further try once turned off', async () => {
    answerWith(vi.fn(down));
    const { rerender } = renderRoutes();
    await elapse(500);
    rerender({ enabled: false, caches: CACHES });
    await elapse(10_000);
    expect(sentAt).toHaveLength(1);
  });

  it(`counts every try towards the ${MAX_REQUESTS} of a visit`, async () => {
    answerWith(vi.fn(down));
    const { result, rerender } = renderRoutes();
    for (let round = 0; round < MAX_REQUESTS + 5; round++) {
      await act(() => vi.advanceTimersByTimeAsync(1100));
      rerender({ enabled: false, caches: CACHES });
      rerender({ enabled: true, caches: CACHES });
    }
    expect(sentAt).toHaveLength(MAX_REQUESTS);
    expect(Math.min(...gaps())).toBeGreaterThanOrEqual(1000);
    expect(result.current.check).toEqual({ status: 'limited' });
  });
});
