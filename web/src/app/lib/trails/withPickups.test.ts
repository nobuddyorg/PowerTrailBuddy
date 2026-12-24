import { describe, expect, it } from 'vitest';

import { distanceMeters } from './geo';
import { pickupsFor, withPickups, type Pickup } from './pickups';
import { scoreTrail } from './scoreTrail';
import {
  DEGREES_PER_METER,
  makeCache,
  meanderingTrail,
  randomSequence,
} from './trails.test-support';
import { DEFAULT_TRAIL_SETTINGS } from './types';
import {
  legMetersFor,
  NO_WALKING_DISTANCES,
  pairKey,
} from './walkingDistances';

const settings = DEFAULT_TRAIL_SETTINGS;
const estimated = { settings, walkingDistances: NO_WALKING_DISTANCES };
const estimatedLegs = legMetersFor(NO_WALKING_DISTANCES, settings.detourFactor);

/** Metres east and north of the equator's zero, where both are the same share of a degree. */
const at = (code: string, east: number, north = 0) =>
  makeCache({
    code,
    latitude: north * DEGREES_PER_METER,
    longitude: east * DEGREES_PER_METER,
  });

// Four trail caches 200 m apart, west to east.
const trailCaches = [0, 200, 400, 600].map((east, index) =>
  at(`GCW${index + 1}`, east),
);
const trail = scoreTrail(trailCaches, { settings, legMeters: estimatedLegs });

/** The pickups as offered for the trail, chosen in the order given. */
const walkWith = (...caches: ReturnType<typeof at>[]) => {
  const chosen = caches.flatMap((cache) =>
    pickupsFor(trail, {
      ...estimated,
      caches: [cache],
      onTrails: new Set<string>(),
      locallyFound: new Set<string>(),
    }),
  );
  expect(chosen).toHaveLength(caches.length);
  return withPickups(trail, { ...estimated, pickups: chosen });
};
const codes = (walk: { caches: readonly { code: string }[] }) =>
  walk.caches.map((cache) => cache.code.replace('GCW', ''));

describe('withPickups', () => {
  it('leaves the trail as it is without pickups', () => {
    expect(withPickups(trail, { ...estimated, pickups: [] })).toEqual({
      caches: trailCaches,
      detourMeters: 0,
      detourMinutes: 0,
    });
  });

  it('fetches one that lies before its nearest trail cache before it, at no detour', () => {
    const walk = walkWith(at('GCB', 340));
    expect(codes(walk)).toEqual(['1', '2', 'GCB', '3', '4']);
    expect(walk.detourMeters).toBeCloseTo(0, 6);
    expect(walk.detourMinutes).toBeCloseTo(3, 6);
  });

  it('fetches one that lies behind its nearest trail cache after it', () => {
    expect(codes(walkWith(at('GCB', 460)))).toEqual([
      '1',
      '2',
      '3',
      'GCB',
      '4',
    ]);
  });

  it('goes after the trail cache unless before it saves over a metre', () => {
    expect(codes(walkWith(at('GCB', 400, 80)))).toEqual([
      '1',
      '2',
      '3',
      'GCB',
      '4',
    ]);
    // Every metre west of the trail cache makes the way before it 2.4 m shorter than the one after.
    expect(codes(walkWith(at('GCB', 399.7, 80)))[3]).toBe('GCB');
    expect(codes(walkWith(at('GCB', 399.5, 80)))[2]).toBe('GCB');
  });

  it('keeps both ends of the trail, for pickups beyond them too', () => {
    expect(codes(walkWith(at('GCB', -50), at('GCC', 650)))).toEqual([
      '1',
      'GCB',
      '2',
      '3',
      'GCC',
      '4',
    ]);
  });

  it('passes several in one gap in walking order, whichever was chosen first', () => {
    const [a, b, c] = [at('GCA', 230), at('GCB', 270), at('GCC', 340)];
    const inOrder = ['1', '2', 'GCA', 'GCB', 'GCC', '3', '4'];
    for (const chosen of [
      [a, b, c],
      [b, a, c],
      [c, b, a],
      [a, c, b],
    ]) {
      const walk = walkWith(...chosen);
      expect(codes(walk)).toEqual(inOrder);
      expect(walk.detourMeters).toBeCloseTo(0, 6);
      expect(walk.detourMinutes).toBeCloseTo(9, 6);
    }
  });

  it('adds what the walk grows by, less than the single detours of two side by side', () => {
    const [a, b] = [at('GCA', 290, 100), at('GCB', 310, 100)];
    const walk = walkWith(a, b);
    expect(codes(walk)).toEqual(['1', '2', 'GCA', 'GCB', '3', '4']);
    const grown =
      (distanceMeters(trailCaches[1], a) +
        distanceMeters(a, b) +
        distanceMeters(b, trailCaches[2]) -
        distanceMeters(trailCaches[1], trailCaches[2])) *
      settings.detourFactor;
    expect(walk.detourMeters).toBeCloseTo(grown, 6);
    expect(walk.detourMinutes).toBeCloseTo((grown / 4000) * 60 + 6, 6);
    expect(walk.detourMeters).toBeLessThan(
      walkWith(a).detourMeters + walkWith(b).detourMeters,
    );
  });

  describe('with walking routes known', () => {
    const north = at('GCN', 400, 80);
    const pickup: Pickup = {
      cache: north,
      nearCode: 'GCW3',
      detourMeters: 0,
      detourMinutes: 0,
    };
    const routed = (...legs: [number, number][]) =>
      withPickups(trail, {
        pickups: [pickup],
        settings,
        walkingDistances: new Map(
          legs.map(([index, meters]) => [
            pairKey(north, trailCaches[index]),
            meters,
          ]),
        ),
      });

    it('never takes the way no path joins', () => {
      expect(codes(routed([3, Infinity]))).toEqual(['1', '2', 'GCN', '3', '4']);
      expect(codes(routed([1, Infinity]))).toEqual(['1', '2', '3', 'GCN', '4']);
    });

    it('goes before the trail cache from more than a metre saved on', () => {
      const [, west, near, east] = trailCaches;
      const slotWith = (metersToWest: number) =>
        codes(
          withPickups(trail, {
            pickups: [pickup],
            settings,
            walkingDistances: new Map([
              [pairKey(west, near), 260],
              [pairKey(near, east), 260],
              [pairKey(near, north), 80],
              [pairKey(north, east), 200],
              [pairKey(west, north), metersToWest],
            ]),
          }),
        ).indexOf('GCN');
      expect(slotWith(199)).toBe(3);
      expect(slotWith(198.9)).toBe(2);
    });

    it('never says the walk gets shorter', () => {
      const walk = routed([2, 10], [3, 20]);
      expect(walk.detourMeters).toBe(0);
      expect(walk.detourMinutes).toBe(3);
    });
  });

  it('costs one pickup what it was offered for, and never moves a trail cache', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const random = randomSequence(seed);
      const chain = meanderingTrail('GCM', { count: 30, random });
      const extra = Array.from({ length: 10 }, (_, index) => {
        const beside = chain[Math.floor(random() * chain.length)];
        return makeCache({
          code: `GCX${index}`,
          terrain: 4,
          latitude:
            beside.latitude + (random() - 0.5) * 200 * DEGREES_PER_METER,
          longitude:
            beside.longitude + (random() - 0.5) * 200 * DEGREES_PER_METER,
        });
      });
      const winding = scoreTrail(chain, {
        settings,
        legMeters: estimatedLegs,
      });
      const offered = pickupsFor(winding, {
        ...estimated,
        caches: extra,
        onTrails: new Set(),
        locallyFound: new Set(),
      });
      expect(offered).toHaveLength(10);
      for (const single of offered) {
        const walk = withPickups(winding, { ...estimated, pickups: [single] });
        expect(walk.detourMeters).toBeCloseTo(single.detourMeters, 6);
        expect(walk.detourMinutes).toBeCloseTo(single.detourMinutes, 6);
      }
      const { caches } = withPickups(winding, {
        ...estimated,
        pickups: offered,
      });
      expect(caches).toHaveLength(40);
      expect(caches.filter((cache) => chain.includes(cache))).toEqual(chain);
      expect([caches[0], caches.at(-1)]).toEqual([chain[0], chain.at(-1)]);
    }
  });
});
