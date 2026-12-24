import { describe, expect, it } from 'vitest';

import { syntheticCache } from './gpx.test-support';
import { mergeCaches, type IncomingCaches } from './mergeCaches';
import { isSampleOnly, SAMPLE_SOURCES } from './sample';
import type { Geocache } from './types';

const [MAIN, WAYPOINTS] = SAMPLE_SOURCES;

function from(index: number, ...sources: string[]): Geocache {
  return syntheticCache(index, { sources });
}

describe('isSampleOnly', () => {
  it.each([
    [[MAIN], true],
    [[MAIN, WAYPOINTS], true],
    [['26071826', MAIN], false],
    [['26071826'], false],
    [[], false],
  ])('for a cache of %j is %s', (sources, expected) => {
    expect(isSampleOnly(from(1, ...sources))).toBe(expected);
  });
});

describe('mergeCaches: the bundled sample', () => {
  const sample = [from(1, MAIN), from(2, MAIN)];
  const own = from(3, '26071826');
  const importOf = (...caches: Geocache[]): IncomingCaches => ({
    caches,
    sources: [...new Set(caches.flatMap((cache) => cache.sources))],
  });

  it('makes way for the first cache of the user, without counting as removed', () => {
    expect(mergeCaches(sample, importOf(own))).toEqual({
      caches: [own],
      removedCount: 0,
    });
  });

  it('makes way too when the sample is picked along with a query of the user', () => {
    expect(mergeCaches(sample, importOf(sample[0], own))).toEqual({
      caches: [sample[0], own],
      removedCount: 0,
    });
  });

  it('stays when an import brings no cache: a waypoints file, a refused file, a removed query', () => {
    for (const sources of [['26071826-wpts'], []]) {
      expect(mergeCaches(sample, { caches: [], sources })).toEqual({
        caches: sample,
        removedCount: 0,
      });
    }
  });

  it('is unchanged when loaded twice', () => {
    expect(mergeCaches(sample, importOf(...sample))).toEqual({
      caches: sample,
      removedCount: 0,
    });
  });

  it('joins the caches of the user when loaded on top of them', () => {
    expect(mergeCaches([own], importOf(...sample)).caches).toEqual([
      own,
      ...sample,
    ]);
  });

  it('leaves caches stored before queries were kept, and ones a query of the user lists too', () => {
    const unknown = from(4);
    const shared = from(5, '26071827', MAIN);

    const merged = mergeCaches([...sample, unknown, shared], importOf(own));

    expect(merged).toEqual({ caches: [unknown, shared, own], removedCount: 0 });
  });
});
