import { describe, expect, it } from 'vitest';

import type { Geocache } from '../geocache/types';
import { distanceMeters } from './geo';
import { pickupsFor, withPickups, type Pickup } from './pickups';
import { scoreTrail } from './scoreTrail';
import {
  DEGREES_PER_METER,
  eastwardChain,
  makeCache,
  shuffledWithSeed,
} from './trails.test-support';
import { DEFAULT_TRAIL_SETTINGS, type TrailSettings } from './types';
import {
  BARRIER_FACTOR,
  legMetersFor,
  NO_WALKING_DISTANCES,
  pairKey,
} from './walkingDistances';

const settings: TrailSettings = DEFAULT_TRAIL_SETTINGS;

// Five trail caches 100 m apart, west to east.
const trailCaches = eastwardChain(
  { latitude: 48, longitude: 11 },
  { count: 5, spacingMeters: 100 },
).map((position, index) =>
  makeCache({ code: `GCP0${index + 1}`, ...position }),
);
const trail = scoreTrail(trailCaches, {
  settings,
  legMeters: legMetersFor(NO_WALKING_DISTANCES, settings.detourFactor),
});

/** A cache `meters` north (south when negative) of a trail cache. */
function beside(
  index: number,
  meters: number,
  overrides: Partial<Geocache>,
): Geocache {
  return makeCache({
    ...overrides,
    latitude: trailCaches[index].latitude + meters * DEGREES_PER_METER,
    longitude: trailCaches[index].longitude,
  });
}

const onTrails = new Set([...trailCaches.map((cache) => cache.code), 'GCO1']);
const noMarks = new Set<string>();

const codes = (pickups: readonly Pickup[]) =>
  pickups.map((pickup) => pickup.cache.code);

describe('pickupsFor', () => {
  const earthcache = beside(0, 20, { code: 'GCE1', type: 'earthcache' });
  const hard = beside(1, 50, { code: 'GCH1', difficulty: 4 });
  const steep = beside(4, 80, { code: 'GCT1', terrain: 3.5 });
  const between = makeCache({
    code: 'GCN1',
    latitude: trailCaches[3].latitude + 40 * DEGREES_PER_METER,
    // Nearer the fourth cache than the third.
    longitude: (2 * trailCaches[3].longitude + trailCaches[2].longitude) / 3,
  });
  const leftOut = [
    beside(1, 30, { code: 'GCX1', type: 'mystery' }),
    beside(1, 30, { code: 'GCX2', type: 'multi' }),
    beside(1, 30, { code: 'GCX3', type: 'event' }),
    beside(0, 30, { code: 'GCD1', difficulty: 4, available: false }),
    beside(0, 30, { code: 'GCA1', archived: true }),
    beside(0, 30, { code: 'GCF1', found: true }),
    beside(0, 30, { code: 'GCM1' }),
    beside(2, 30, { code: 'GCO1' }),
    beside(2, 400, { code: 'GCZ1' }),
  ];
  const caches = [...trailCaches, steep, between, hard, earthcache, ...leftOut];
  const input = {
    caches,
    onTrails,
    settings,
    locallyFound: new Set(['GCM1']),
    walkingDistances: NO_WALKING_DISTANCES,
  };

  it('finds the caches the settings keep off the trail, close to it, in its order', () => {
    expect(codes(pickupsFor(trail, input))).toEqual([
      'GCE1',
      'GCH1',
      'GCN1',
      'GCT1',
    ]);
  });

  it('takes the nearest trail cache and walks there and back with the detour factor', () => {
    const pickups = pickupsFor(trail, input);
    expect(pickups.map((pickup) => pickup.nearCode)).toEqual([
      'GCP01',
      'GCP02',
      'GCP04',
      'GCP05',
    ]);
    const [, toHard] = pickups;
    const meters = 2 * distanceMeters(hard, trailCaches[1]) * 1.3;
    expect(toHard.detourMeters).toBeCloseTo(meters, 9);
    // At 4 km/h, plus 3 minutes at the cache.
    expect(toHard.detourMinutes).toBeCloseTo((meters / 4000) * 60 + 3, 9);
    expect(toHard.cache).toBe(hard);
  });

  it('keeps a cache that passes every filter but is on no trail', () => {
    const leftOver = beside(2, 60, { code: 'GCL1' });
    expect(codes(pickupsFor(trail, { ...input, caches: [leftOver] }))).toEqual([
      'GCL1',
    ]);
  });

  it('needs a cache strictly closer than the largest gap', () => {
    const exact = distanceMeters(hard, trailCaches[1]);
    const near = { ...input, caches: [hard] };
    expect(
      pickupsFor(trail, {
        ...near,
        settings: { ...settings, maxGapMeters: exact },
      }),
    ).toEqual([]);
    expect(
      codes(
        pickupsFor(trail, {
          ...near,
          settings: { ...settings, maxGapMeters: exact + 0.001 },
        }),
      ),
    ).toEqual(['GCH1']);
  });

  it('puts the shorter detour first at one cache, then the smaller code', () => {
    const far = beside(1, 90, { code: 'GCH4' });
    const twinB = beside(1, -30, { code: 'GCH3' });
    const twinA = beside(1, -30, { code: 'GCH2' });
    expect(
      codes(pickupsFor(trail, { ...input, caches: [far, twinB, twinA] })),
    ).toEqual(['GCH2', 'GCH3', 'GCH4']);
  });

  it('follows the trail order before the detour', () => {
    const farAtStart = beside(0, 250, { code: 'GCB1' });
    const nearAtEnd = beside(4, 10, { code: 'GCA1' });
    expect(
      codes(pickupsFor(trail, { ...input, caches: [nearAtEnd, farAtStart] })),
    ).toEqual(['GCB1', 'GCA1']);
  });

  it('offers only the types found at their listed coordinates', () => {
    const everyType = (
      [
        'traditional',
        'multi',
        'mystery',
        'letterbox',
        'wherigo',
        'earthcache',
        'virtual',
        'webcam',
        'event',
        'other',
      ] as const
    ).map((type) => beside(2, 40, { code: `GCY${type}`, type }));
    expect(
      pickupsFor(trail, { ...input, caches: everyType }).map(
        (pickup) => pickup.cache.type,
      ),
    ).toEqual(['earthcache', 'letterbox', 'traditional', 'virtual', 'webcam']);
  });

  it('does not depend on the order of the caches', () => {
    const expected = pickupsFor(trail, input);
    for (const seed of [1, 2, 3]) {
      expect(
        pickupsFor(trail, {
          ...input,
          caches: shuffledWithSeed(caches, seed),
        }),
      ).toEqual(expected);
    }
  });

  it('finds none without caches close by', () => {
    expect(
      pickupsFor(trail, {
        ...input,
        caches: trailCaches,
        locallyFound: noMarks,
      }),
    ).toEqual([]);
  });

  describe('with walking routes known', () => {
    /** What a cache between two trail caches is offered as, with its routed metres to each. */
    const offered = (toSecond: number, toThird: number) =>
      pickupsFor(trail, {
        ...input,
        caches: [halfway],
        walkingDistances: new Map([
          [pairKey(halfway, trailCaches[1]), toSecond],
          [pairKey(trailCaches[2], halfway), toThird],
          // Too far in a straight line for the settings below, whatever the route.
          [pairKey(halfway, trailCaches[4]), 1],
        ]),
        settings: { ...settings, maxGapMeters: 100 },
      });
    const halfway = makeCache({
      code: 'GCHW',
      latitude: trailCaches[1].latitude,
      longitude: (trailCaches[1].longitude + trailCaches[2].longitude) / 2,
    });
    const barrierMeters = BARRIER_FACTOR * 100 * settings.detourFactor;

    it('goes to the trail cache with the shortest walk, not the shortest line', () => {
      const [pickup] = offered(180, 70);
      expect(pickup.nearCode).toBe('GCP03');
      expect(pickup.detourMeters).toBe(140);
    });

    it('takes the first of two as near in the trail', () => {
      expect(offered(80, 80)[0].nearCode).toBe('GCP02');
      const backwards = { ...trail, caches: [...trail.caches].reverse() };
      const [pickup] = pickupsFor(backwards, {
        ...input,
        caches: [halfway],
        walkingDistances: new Map([
          [pairKey(halfway, trailCaches[1]), 80],
          [pairKey(halfway, trailCaches[2]), 80],
        ]),
      });
      expect(pickup.nearCode).toBe('GCP03');
    });

    it('goes round a barrier to the next trail cache in reach', () => {
      expect(offered(Infinity, 180)[0].nearCode).toBe('GCP03');
      expect(offered(barrierMeters, barrierMeters + 1)[0].nearCode).toBe(
        'GCP02',
      );
    });

    it('offers no cache across a barrier from the whole trail', () => {
      expect(offered(barrierMeters + 1, Infinity)).toEqual([]);
    });
  });
});

describe('withPickups', () => {
  const [a, b, c] = trailCaches;
  const pickup = (code: string, nearCode: string): Pickup => ({
    cache: makeCache({ code }),
    nearCode,
    detourMeters: 0,
    detourMinutes: 0,
  });

  it('puts each pickup after its trail cache, and before the last one so the walk ends on the trail', () => {
    const result = withPickups(
      [a, b, c],
      [
        pickup('GCQ1', a.code),
        pickup('GCQ3', b.code),
        pickup('GCQ4', b.code),
        pickup('GCQ2', c.code),
      ],
    );
    expect(result.map((cache) => cache.code)).toEqual([
      'GCP01',
      'GCQ1',
      'GCP02',
      'GCQ3',
      'GCQ4',
      'GCQ2',
      'GCP03',
    ]);
  });

  it('leaves the trail as it is without pickups', () => {
    expect(withPickups([a, b, c], [])).toEqual([a, b, c]);
  });
});
