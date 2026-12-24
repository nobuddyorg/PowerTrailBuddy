import { describe, expect, it } from 'vitest';

import { syntheticCache } from './gpx.test-support';
import { mergeCaches } from './mergeCaches';
import { storedQueries } from './storedQueries';

const CACHES = [
  syntheticCache(3, { name: 'Third', sources: ['b'] }),
  syntheticCache(2, { name: 'Second', sources: ['a', 'b'] }),
  syntheticCache(4, { name: 'Fourth', sources: ['b'] }),
  syntheticCache(1, { name: 'First', sources: ['a'] }),
  syntheticCache(5, { name: 'Unknown', sources: [] }),
];

describe('storedQueries', () => {
  it('lists each query in order, with all its caches, those only it lists, and one by name', () => {
    expect(storedQueries(CACHES)).toEqual([
      { source: 'a', cacheCount: 2, ownCacheCount: 1, exampleName: 'First' },
      { source: 'b', cacheCount: 3, ownCacheCount: 2, exampleName: 'Second' },
    ]);
  });

  it('lists none for caches that name no query', () => {
    expect(storedQueries([syntheticCache(1)])).toEqual([]);
  });

  it('counts as its own just the caches that go when a query is removed', () => {
    for (const { source, ownCacheCount } of storedQueries(CACHES)) {
      const { removedCount } = mergeCaches(CACHES, {
        caches: [],
        sources: [source],
      });
      expect(removedCount).toBe(ownCacheCount);
    }
  });

  it('does not reorder the caches it is given', () => {
    const before = [...CACHES];
    storedQueries(CACHES);
    expect(CACHES).toEqual(before);
  });
});
