// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fileOf, gpxOf } from './lib/geocache/gpx.test-support';
import type { Geocache } from './lib/geocache/types';
import { makeCaches, makeTrail } from './lib/ui-logic/ui.test-support';
import type { WalkState } from './lib/walk/walk';
import {
  memoryIdb,
  storedValue,
  storeValue,
} from './data/memoryIdb.test-support';
import { useAppState } from './useAppState';

vi.mock('idb-keyval', () => import('./data/memoryIdb.test-support'));
// No window tells another here: each shows what the other stored only once it is looked at.
vi.mock('./data/otherWindows', () => {
  const NO_OTHER_WINDOWS = { tell: () => {}, close: () => {} };
  return { NO_OTHER_WINDOWS, connectOtherWindows: () => NO_OTHER_WINDOWS };
});

const CACHES = makeCaches(6, 'GCAPP');
const TRAIL = makeTrail({ id: 'walk-trail', caches: CACHES });

const pqFile = (caches: readonly Geocache[], name = 'pq.gpx') =>
  fileOf(gpxOf(caches), name);

let visibility: DocumentVisibilityState;

/** Both windows of a test share one document, so each hears this and reads storage again. */
async function show(state: DocumentVisibilityState = 'visible') {
  visibility = state;
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function openWindow() {
  const { result } = renderHook(() => useAppState());
  await waitFor(() => expect(result.current.ready).toBe(true));
  return result;
}

/** Two windows on one walk, the second opened when nothing was recorded yet. */
async function openTwoOnAWalk() {
  storeValue('caches', CACHES);
  const first = await openWindow();
  await act(async () => first.current.startWalk(TRAIL));
  return { first, second: await openWindow() };
}

/** Two windows on the same two queries, 'old' with six caches and 'kept' with two. */
async function openWithTwoQueries() {
  const first = await openWindow();
  await act(() =>
    first.current.importFiles([
      pqFile(CACHES, 'old.gpx'),
      pqFile(makeCaches(2, 'GCKEPT'), 'kept.gpx'),
    ]),
  );
  return { first, second: await openWindow() };
}

const storedWalk = () => storedValue('walk') as WalkState | undefined;

beforeEach(() => {
  visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', {
    get: () => visibility,
    configurable: true,
  });
  memoryIdb.reset();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(document, 'visibilityState');
});

describe('one walk in two open windows', () => {
  it('keeps what both recorded, though neither shows the other', async () => {
    const { first, second } = await openTwoOnAWalk();
    await act(async () => {
      first.current.recordOutcome('GCAPP1', 'found');
      first.current.recordOutcome('GCAPP2', 'dnf');
      first.current.recordOutcome('GCAPP3', 'found');
    });
    const times = storedWalk()?.outcomes;

    await act(async () => second.current.recordOutcome('GCAPP4', 'skipped'));

    expect(storedWalk()?.history).toEqual([
      'GCAPP1',
      'GCAPP2',
      'GCAPP3',
      'GCAPP4',
    ]);
    expect(storedWalk()?.outcomes).toMatchObject({ ...times });
    expect(second.current.walk?.history).toEqual(['GCAPP4']);
    expect(second.current.walk?.outcomes.GCAPP4).toEqual(
      storedWalk()?.outcomes.GCAPP4,
    );
  });

  it('takes back the outcome its own window shows, not the last one stored', async () => {
    const { first, second } = await openTwoOnAWalk();
    await act(async () => second.current.recordOutcome('GCAPP1', 'found'));
    await act(async () => {
      first.current.recordOutcome('GCAPP2', 'found');
      first.current.recordOutcome('GCAPP3', 'dnf');
    });

    await act(async () => second.current.undoOutcome());

    expect(storedWalk()?.history).toEqual(['GCAPP2', 'GCAPP3']);
    expect(second.current.walk?.history).toEqual([]);
    expect(storedValue('locally-found')).toEqual(['GCAPP2']);
  });

  it('turns around only the caches still open in both', async () => {
    const { first, second } = await openTwoOnAWalk();
    await act(async () => first.current.recordOutcome('GCAPP1', 'found'));

    await act(async () => second.current.reverseWalk());

    expect(storedWalk()?.history).toEqual(['GCAPP1']);
    expect(storedWalk()?.codes).toEqual([
      'GCAPP1',
      'GCAPP6',
      'GCAPP5',
      'GCAPP4',
      'GCAPP3',
      'GCAPP2',
    ]);
  });

  it('takes heading for a cache back, keeping what the other window recorded since', async () => {
    const { first, second } = await openTwoOnAWalk();
    await act(async () => second.current.recordOutcome('GCAPP2', 'skipped'));
    await act(async () => first.current.recordOutcome('GCAPP1', 'found'));
    const skip = storedWalk()?.outcomes.GCAPP2;
    let takeBack = () => {};
    await act(async () => {
      takeBack = second.current.headForCache('GCAPP2');
    });
    expect(storedWalk()?.history).toEqual(['GCAPP1']);
    await act(async () => first.current.recordOutcome('GCAPP4', 'dnf'));

    await act(async () => takeBack());

    expect(storedWalk()?.codes).toEqual(CACHES.map((cache) => cache.code));
    expect(storedWalk()?.outcomes).toMatchObject({
      GCAPP1: { outcome: 'found' },
      GCAPP2: skip,
      GCAPP4: { outcome: 'dnf' },
    });
    expect(second.current.walk?.history).toEqual(['GCAPP2']);
  });

  it('does not bring back a walk ended elsewhere by taking a heading back', async () => {
    const { first, second } = await openTwoOnAWalk();
    let takeBack = () => {};
    await act(async () => {
      takeBack = second.current.headForCache('GCAPP3');
    });
    await act(async () => first.current.endWalk());

    await act(async () => takeBack());

    expect(storedWalk()).toBeUndefined();
    expect(second.current.walk).toBeUndefined();
  });

  it('never brings back a walk the other window ended, and ends it here too', async () => {
    const { first, second } = await openTwoOnAWalk();
    await act(async () => first.current.endWalk());

    await act(async () => second.current.recordOutcome('GCAPP1', 'found'));

    expect(storedWalk()).toBeUndefined();
    expect(second.current.walk).toBeUndefined();
    // Found all the same: the user said so.
    expect(storedValue('locally-found')).toEqual(['GCAPP1']);
    expect((await openWindow()).current.walk).toBeUndefined();
  });

  it('leaves the next walk of the other window alone, and goes on with it', async () => {
    const { second } = await openTwoOnAWalk();
    const next: WalkState = {
      ...storedWalk()!,
      startedAt: '2026-07-02T09:00:00.000Z',
    };
    storeValue('walk', next);

    await act(async () => second.current.recordOutcome('GCAPP1', 'dnf'));

    expect(storedWalk()).toEqual(next);
    expect(second.current.walk).toEqual(next);
  });

  it('stays with the walk begun here while an outcome of the one before is stored', async () => {
    const { first } = await openTwoOnAWalk();
    storeValue('walk', undefined);
    vi.useFakeTimers({ now: Date.now() + 60_000, toFake: ['Date'] });

    await act(async () => {
      first.current.recordOutcome('GCAPP1', 'dnf');
      first.current.startWalk(makeTrail({ id: 'next', caches: CACHES }));
    });

    expect(first.current.walk?.trailId).toBe('next');
    expect(storedWalk()).toEqual(first.current.walk);
  });
});

describe('a window that is looked at again', () => {
  it('shows the walk and the marks as the other window left them', async () => {
    const { first, second } = await openTwoOnAWalk();
    await act(async () => {
      first.current.recordOutcome('GCAPP1', 'found');
      first.current.ignore('GCAPP6');
    });
    expect(second.current.walk?.history).toEqual([]);

    await show();

    expect(second.current.walk).toEqual(first.current.walk);
    expect([...second.current.locallyFound]).toEqual(['GCAPP1']);
    expect([...second.current.ignored]).toEqual(['GCAPP6']);
  });

  it('shows a walk that ended as ended', async () => {
    const { first, second } = await openTwoOnAWalk();
    await act(async () => first.current.endWalk());

    await show();

    expect(second.current.walk).toBeUndefined();
  });

  it('reads nothing while hidden, nor when it could not read before', async () => {
    const { first, second } = await openTwoOnAWalk();
    await act(async () => first.current.recordOutcome('GCAPP1', 'found'));
    await show('hidden');
    expect(second.current.walk?.history).toEqual([]);

    memoryIdb.refuseReads = true;
    const unread = await openWindow();
    expect(unread.current.error).toBe('load-failed');
    await act(async () => unread.current.dismissError());
    memoryIdb.refuseReads = false;
    await show();
    expect(unread.current.walk).toBeUndefined();
  });

  it('keeps the same objects when nothing changed, so no trail is found again', async () => {
    const { first, second } = await openTwoOnAWalk();
    await act(async () => first.current.recordOutcome('GCAPP1', 'found'));
    await show();
    const { walk, locallyFound, ignored, caches } = second.current;

    await show();

    expect(second.current.walk).toBe(walk);
    expect(second.current.locallyFound).toBe(locallyFound);
    expect(second.current.ignored).toBe(ignored);
    expect(second.current.caches).toBe(caches);
  });

  it('shows what the other window imported, and an emptied store as empty', async () => {
    const { first, second } = await openTwoOnAWalk();
    const more = pqFile(makeCaches(2, 'GCMORE'), 'more.gpx');
    await act(() => first.current.importFiles([more]));

    await show();
    expect(second.current.caches).toHaveLength(8);
    expect(second.current.importInfo).toEqual(first.current.importInfo);

    await act(() => first.current.clearData());
    await show();
    expect(second.current.caches).toEqual([]);
    expect(second.current.walk).toBeUndefined();
  });

  it('shows a query removed in the other window as gone', async () => {
    const { first, second } = await openWithTwoQueries();
    const { at } = second.current.importInfo!;

    await act(() => first.current.removeQuery('old'));
    await show();

    expect(second.current.caches).toHaveLength(2);
    expect(second.current.importInfo?.at).toBe(at);
    const { caches } = second.current;
    await show();
    expect(second.current.caches).toBe(caches);
  });

  it('stops asking for walking routes the user turned off in the other window', async () => {
    const first = await openWindow();
    act(() => first.current.setPreferences({ walkingRoutes: true }));
    const second = await openWindow();
    act(() => second.current.setPreferences({ sort: 'shortest' }));
    act(() => first.current.setPreferences({ walkingRoutes: false }));

    await show();

    expect(second.current.preferences).toEqual({
      sort: 'shortest',
      showOtherCaches: true,
      walkingRoutes: false,
    });
    expect(first.current.preferences.sort).toBe('rate');
  });

  it('keeps an outcome recorded while it reads', async () => {
    const { first, second } = await openTwoOnAWalk();
    await act(async () => first.current.recordOutcome('GCAPP1', 'found'));

    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      second.current.recordOutcome('GCAPP2', 'dnf');
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(second.current.walk?.history).toEqual(['GCAPP1', 'GCAPP2']);
    expect(storedWalk()?.history).toEqual(['GCAPP1', 'GCAPP2']);
  });

  it('no longer listens once closed', async () => {
    const { unmount } = renderHook(() => useAppState());
    await act(() => Promise.resolve());
    const removed = vi.spyOn(document, 'removeEventListener');
    unmount();
    expect(removed).toHaveBeenCalledWith(
      'visibilitychange',
      expect.any(Function),
    );
  });

  it('says so when storage cannot be read any more, and keeps what it shows', async () => {
    const { second } = await openTwoOnAWalk();
    memoryIdb.refuseReads = true;

    await show();

    expect(second.current.error).toBe('load-failed');
    expect(second.current.walk?.codes).toHaveLength(6);
  });
});

// Full storage: what the window shows is then all there is of it.
describe('a window whose writes were refused', () => {
  it('keeps its walk on the screen, and stores it whole once it can', async () => {
    storeValue('caches', CACHES);
    const app = await openWindow();
    memoryIdb.refuseWrites = true;
    await act(async () => app.current.startWalk(TRAIL));
    await act(async () => app.current.recordOutcome('GCAPP1', 'found'));
    expect(app.current.error).toBe('save-failed');

    await show();
    expect(app.current.walk?.history).toEqual(['GCAPP1']);

    memoryIdb.refuseWrites = false;
    await act(async () => app.current.recordOutcome('GCAPP2', 'dnf'));
    expect(storedWalk()?.history).toEqual(['GCAPP1', 'GCAPP2']);
    expect(app.current.walk).toEqual(storedWalk());
  });

  it('goes on keeping what the other window records, once its walk is stored again', async () => {
    const { first, second } = await openTwoOnAWalk();
    memoryIdb.refuseWrites = true;
    await act(async () => second.current.recordOutcome('GCAPP1', 'dnf'));
    memoryIdb.refuseWrites = false;
    await act(async () => second.current.recordOutcome('GCAPP2', 'dnf'));
    await act(async () => first.current.recordOutcome('GCAPP3', 'dnf'));

    await act(async () => second.current.recordOutcome('GCAPP4', 'dnf'));

    expect(storedWalk()?.history).toEqual([
      'GCAPP1',
      'GCAPP2',
      'GCAPP3',
      'GCAPP4',
    ]);
  });

  it('neither overwrites nor brings back the walk of the other one, if only its import was refused', async () => {
    const { first, second } = await openTwoOnAWalk();
    memoryIdb.refuseWrites = true;
    const more = pqFile(makeCaches(2, 'GCMORE'), 'more.gpx');
    await act(() => second.current.importFiles([more]));
    expect(second.current.error).toBe('save-failed');
    memoryIdb.refuseWrites = false;
    await act(async () => first.current.recordOutcome('GCAPP1', 'found'));

    await act(async () => second.current.recordOutcome('GCAPP2', 'dnf'));
    expect(storedWalk()?.history).toEqual(['GCAPP1', 'GCAPP2']);

    await act(async () => first.current.endWalk());
    await act(async () => second.current.recordOutcome('GCAPP3', 'dnf'));
    expect(storedWalk()).toBeUndefined();
    expect(second.current.walk).toBeUndefined();
  });

  it('keeps an outcome refused while it reads', async () => {
    const { first } = await openTwoOnAWalk();
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      memoryIdb.refuseWrites = true;
      first.current.recordOutcome('GCAPP1', 'found');
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(first.current.error).toBe('save-failed');
    expect(first.current.walk?.history).toEqual(['GCAPP1']);
  });

  it('keeps an import that could not be stored', async () => {
    const app = await openWindow();
    memoryIdb.refuseWrites = true;
    await act(() => app.current.importFiles([pqFile(CACHES)]));

    await show();

    expect(app.current.caches).toHaveLength(6);
  });

  it('keeps that import when a query is removed to make room, and at the next import', async () => {
    const { first: app } = await openWithTwoQueries();
    memoryIdb.refuseWrites = true;
    await act(() =>
      app.current.importFiles([pqFile(makeCaches(3, 'GCNEW'), 'new.gpx')]),
    );
    memoryIdb.refuseWrites = false;

    await act(() => app.current.removeQuery('old'));
    const codes = () => app.current.caches.map((cache) => cache.code);
    const kept = ['GCKEPT1', 'GCKEPT2', 'GCNEW1', 'GCNEW2', 'GCNEW3'];
    expect(codes()).toEqual(kept);
    expect(storedValue('caches')).toHaveLength(2);

    const more = pqFile(makeCaches(1, 'GCMORE'), 'more.gpx');
    await act(() => app.current.importFiles([more]));
    expect(codes()).toEqual([...kept, 'GCMORE1']);
    expect(storedValue('caches')).toHaveLength(3);
  });

  it('shows what is stored again after that import was cleared', async () => {
    const { first, second } = await openWithTwoQueries();
    memoryIdb.refuseWrites = true;
    await act(() => first.current.importFiles([pqFile(CACHES, 'new.gpx')]));
    memoryIdb.refuseWrites = false;
    await act(() => first.current.clearData());
    await act(() => second.current.importFiles([pqFile(CACHES, 'new.gpx')]));

    const more = pqFile(makeCaches(1, 'GCMORE'), 'more.gpx');
    await act(() => first.current.importFiles([more]));

    expect(first.current.caches).toHaveLength(7);
  });
});

// The installed app and a browser tab each hold their own copy; what either does must survive a reload.
describe('two open windows', () => {
  const MORE = makeCaches(2, 'GCMORE');
  const codesOf = (caches: readonly Geocache[]) =>
    caches.map((cache) => cache.code);

  it('keeps the imports of both, and shows the other one at the next import', async () => {
    const first = await openWindow();
    const second = await openWindow();

    await act(() => second.current.importFiles([pqFile(CACHES)]));
    await act(() => first.current.importFiles([pqFile(MORE, 'more.gpx')]));

    const all = [...codesOf(CACHES), ...codesOf(MORE)];
    expect(codesOf(first.current.caches)).toEqual(all);
    expect(first.current.lastImport?.cacheCount).toBe(2);
    const reloaded = await openWindow();
    expect(codesOf(reloaded.current.caches)).toEqual(all);
  });

  it('keeps the record of an import made elsewhere when a query is removed here', async () => {
    const { first, second } = await openWithTwoQueries();
    await act(() => first.current.importFiles([pqFile(MORE, 'more.gpx')]));

    await act(() => second.current.removeQuery('old'));

    expect(storedValue('last-import')).toMatchObject({
      ...first.current.importInfo,
    });
    expect(codesOf(second.current.caches)).toContain('GCMORE1');
  });

  it('leaves nothing in a store cleared elsewhere when a query is removed here', async () => {
    const { first, second } = await openWithTwoQueries();
    await act(() => first.current.clearData());

    await act(() => second.current.removeQuery('old'));

    expect(storedValue('caches')).toEqual([]);
    expect(storedValue('last-import')).toBeUndefined();
    await show();
    expect(second.current.importInfo).toBeUndefined();
  });

  it('never turns walking routes back on by sorting in an outdated one', async () => {
    const first = await openWindow();
    act(() => first.current.setPreferences({ walkingRoutes: true }));
    const second = await openWindow();
    act(() => first.current.setPreferences({ walkingRoutes: false }));

    act(() => second.current.setPreferences({ sort: 'shortest' }));

    expect(storedValue('preferences')).toMatchObject({
      sort: 'shortest',
      walkingRoutes: false,
    });
  });

  it('keeps the found and ignored marks of both', async () => {
    const first = await openWindow();
    const second = await openWindow();

    act(() => {
      second.current.markFound('GCAPP1');
      second.current.ignore('GCAPP2');
    });
    act(() => {
      first.current.markFound('GCMORE1');
      first.current.ignore('GCMORE2');
    });
    await act(() => Promise.resolve());

    const reloaded = await openWindow();
    expect([...reloaded.current.locallyFound]).toEqual(['GCAPP1', 'GCMORE1']);
    expect([...reloaded.current.ignored]).toEqual(['GCAPP2', 'GCMORE2']);
  });

  it('takes back one mark another window made, keeping its others', async () => {
    const first = await openWindow();
    const second = await openWindow();
    act(() => {
      second.current.markFound('GCAPP1');
      second.current.markFound('GCAPP3');
      second.current.ignore('GCAPP2');
      second.current.ignore('GCMORE1');
    });

    act(() => {
      first.current.unmarkFound('GCAPP1');
      first.current.unignore('GCAPP2');
    });
    await act(() => Promise.resolve());

    expect(storedValue('locally-found')).toEqual(['GCAPP3']);
    expect(storedValue('ignored')).toEqual(['GCMORE1']);
  });
});
