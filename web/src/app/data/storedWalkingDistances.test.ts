import { beforeEach, describe, expect, it, vi } from 'vitest';

import { makeCache } from '../lib/trails/trails.test-support';
import { pairKey } from '../lib/trails/walkingDistances';
import {
  memoryIdb,
  storedKeys,
  storedValue,
  storeValue,
} from './memoryIdb.test-support';
import {
  addWalkingDistances,
  dropRetiredData,
  loadWalkingDistances,
  mergeIntoStoredCaches,
} from './store';

vi.mock('idb-keyval', () => import('./memoryIdb.test-support'));

const KEY = 'path-walking-distances';

beforeEach(() => {
  memoryIdb.reset();
});

describe('walking distances', () => {
  it('reads none before any were added, and back what was added, unroutable pairs included', async () => {
    expect(await loadWalkingDistances()).toEqual(new Map());
    const distances = new Map([
      ['a|b', 120],
      ['a|c', Infinity],
    ]);
    await addWalkingDistances([...distances]);

    expect(await loadWalkingDistances()).toEqual(distances);
  });

  it('keeps each answer on its own, leaving the ones before as they were', async () => {
    await addWalkingDistances([['a|b', 120]]);
    const [first] = storedKeys();
    await addWalkingDistances([['a|c', 310]]);
    // As another open window adds one.
    storeValue(`${KEY}/other-window`, new Map([['b|c', Infinity]]));

    const names = storedKeys();
    expect(names).toHaveLength(3);
    for (const name of names) expect(name).toMatch(/^path-walking-distances\//);
    expect(storedValue(first)).toEqual(new Map([['a|b', 120]]));
    expect(await loadWalkingDistances()).toEqual(
      new Map([
        ['a|b', 120],
        ['a|c', 310],
        ['b|c', Infinity],
      ]),
    );
  });

  it('keeps only readable entries, and skips an answer in an unexpected shape', async () => {
    storeValue(
      `${KEY}/1`,
      new Map<unknown, unknown>([
        ['a|b', 0],
        ['a|c', -1],
        ['a|d', '12'],
        [7, 12],
        ['a|e', Infinity],
      ]),
    );
    storeValue(`${KEY}/2`, [['b|c', 1]]);
    storeValue(`${KEY}/3`, new Map([['b|d', 5]]));

    expect(await loadWalkingDistances()).toEqual(
      new Map([
        ['a|b', 0],
        ['a|e', Infinity],
        ['b|d', 5],
      ]),
    );
  });

  it('reads nothing but the distances of this build', async () => {
    storeValue('caches', new Map([['a|b', 1]]));
    storeValue('walking-distances', new Map([['a|b', 100]]));

    expect(await loadWalkingDistances()).toEqual(new Map());
  });
});

describe('an import', () => {
  const inQuery = (code: string, latitude: number, longitude = 8) => ({
    ...makeCache({ code, latitude, longitude }),
    sources: ['weekly'],
  });
  const stays = inQuery('GCSTAYS', 47);
  const staysToo = inQuery('GCSTAYS2', 47.001);
  const goes = inQuery('GCGOES', 47.002);
  const moves = inQuery('GCMOVES', 47.003);
  const moved = { ...moves, latitude: 47.0031 };

  it('forgets the distances of caches it took away or moved, and touches no other answer', async () => {
    await mergeIntoStoredCaches({
      caches: [stays, staysToo, goes, moves],
      sources: ['weekly'],
    });
    const whole = new Map([[pairKey(stays, staysToo), 111]]);
    storeValue(`${KEY}/whole`, whole);
    storeValue(
      `${KEY}/partly`,
      new Map([
        [pairKey(staysToo, stays), 112],
        [pairKey(stays, goes), 222],
        [pairKey(staysToo, moves), 333],
      ]),
    );
    storeValue(`${KEY}/unreadable`, 'text');

    await mergeIntoStoredCaches({
      caches: [stays, staysToo, moved],
      sources: ['weekly'],
    });

    await vi.waitFor(() =>
      expect(storedValue(`${KEY}/partly`)).toEqual(
        new Map([[pairKey(stays, staysToo), 112]]),
      ),
    );
    expect(storedValue(`${KEY}/whole`)).toBe(whole);
    expect(storedValue(`${KEY}/unreadable`)).toBe('text');
  });

  it('succeeds though the distances left over cannot be read', async () => {
    const importing = mergeIntoStoredCaches({
      caches: [stays],
      sources: ['weekly'],
    });
    memoryIdb.refuseReads = true;

    expect((await importing).caches).toHaveLength(1);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});

describe('dropRetiredData', () => {
  it('removes the distances of older builds, and nothing of this one', async () => {
    storeValue('walking-distances', new Map([['a|b', 100]]));
    await addWalkingDistances([['a|b', 120]]);

    await dropRetiredData();

    expect(storedKeys()).toEqual([
      expect.stringMatching(/^path-walking-distances\//),
    ]);
    expect(await loadWalkingDistances()).toEqual(new Map([['a|b', 120]]));
  });
});
