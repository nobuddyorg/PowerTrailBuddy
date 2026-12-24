import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { Geocache } from '../geocache/types';
import { closeLoop, roundTrips, type RoundTripLimits } from './roundTrips';
import { walkingMeters } from './scoreTrail';
import { DEGREES_PER_METER, makeCache } from './trails.test-support';
import {
  legMetersFor,
  NO_WALKING_DISTANCES,
  type LegMeters,
} from './walkingDistances';

/** Caches on the equator, given as [east, north] meters, coded GCR0, GCR1, … in input order. */
function onEquator(meters: readonly (readonly [number, number])[]): Geocache[] {
  return meters.map(([east, north], index) =>
    makeCache({
      code: `GCR${index}`,
      latitude: north * DEGREES_PER_METER,
      longitude: east * DEGREES_PER_METER,
    }),
  );
}

/** Caches 100 m apart along a road, straight east. */
const alongRoad = (count: number) =>
  onEquator(Array.from({ length: count }, (_, index) => [index * 100, 0]));

function codesOf(caches: readonly Geocache[]): string[] {
  return caches.map((cache) => cache.code);
}

const numbersOf = (caches: readonly Geocache[]) =>
  caches.map((cache) => Number(cache.code.slice(3)));

const straightLine = legMetersFor(NO_WALKING_DISTANCES, 1);
// Whole meters, so legs of the same length tie exactly.
const straight: LegMeters = (from, to) => Math.round(straightLine(from, to));

const upTo =
  (meters: number): RoundTripLimits['fits'] =>
  (walkMeters) =>
    walkMeters <= meters;

const anyLength = {
  legMeters: straight,
  fits: upTo(Infinity),
  maxReturnMeters: 500,
};

const longestLeg = (loop: readonly Geocache[], legMeters: LegMeters) =>
  Math.max(
    ...loop.map((cache, index) => legMeters(loop.at(index - 1)!, cache)),
  );

describe('closeLoop', () => {
  it('keeps a round trip whose legs all tie as it is', () => {
    const square = onEquator([
      [0, 0],
      [0, 100],
      [100, 100],
      [100, 0],
    ]);
    expect(codesOf(closeLoop(square, anyLength))).toEqual(codesOf(square));
  });

  it('starts after the shortest leg, so that leg is the way back', () => {
    const ring = onEquator([
      [0, 0],
      [0, 100],
      [100, 100],
      [100, 20],
    ]);
    expect(numbersOf(closeLoop(ring, anyLength))).toEqual([3, 0, 1, 2]);
  });

  it('uncrosses a walk into a ring', () => {
    const crossed = onEquator([
      [0, 0],
      [100, 110],
      [100, 0],
      [0, 100],
    ]);
    expect(numbersOf(closeLoop(crossed, anyLength))).toEqual([0, 2, 1, 3]);
  });

  it('keeps the order as given unless the new one walks shorter, routed', () => {
    const crossed = onEquator([
      [0, 0],
      [100, 100],
      [100, 0],
      [0, 100],
    ]);
    expect(
      codesOf(closeLoop(crossed, { ...anyLength, legMeters: () => 50 })),
    ).toEqual(codesOf(crossed));
  });

  it('goes out along a road and back on the caches it passed, without a long way back', () => {
    const road = alongRoad(9);
    const loop = closeLoop(road, anyLength);
    expect(numbersOf(loop)).toEqual([0, 2, 4, 6, 8, 7, 5, 3, 1]);
    expect(walkingMeters(loop, straight)).toBe(walkingMeters(road, straight));
  });

  it('walks straight back where that is no farther than maxReturnMeters', () => {
    expect(
      numbersOf(
        closeLoop(alongRoad(6), { ...anyLength, maxReturnMeters: 500 }),
      ),
    ).toEqual([1, 2, 3, 4, 5, 0]);
    expect(
      numbersOf(
        closeLoop(alongRoad(6), { ...anyLength, maxReturnMeters: 499 }),
      ),
    ).toEqual([0, 2, 4, 5, 3, 1]);
  });

  it('keeps an order that fits rather than one with no leg too long that does not', () => {
    // As given 900 m, 100 of them beyond maxReturnMeters; the other order's legs are all short, but make 940 m.
    const four = alongRoad(4);
    const meters: Record<string, number> = {
      '01': 100,
      '12': 600,
      '23': 100,
      '03': 100,
      '02': 370,
      '13': 370,
    };
    const legMeters: LegMeters = (from, to) =>
      meters[numbersOf([from, to]).sort().join('')] ?? 1000;
    const loopWithin = (limit: number) =>
      closeLoop(four, { legMeters, fits: upTo(limit), maxReturnMeters: 500 });
    expect(walkingMeters(loopWithin(939), legMeters)).toBe(900);
    expect(walkingMeters(loopWithin(940), legMeters)).toBe(940);
  });

  it('goes out and back where no path leads from the last cache to the first', () => {
    // Improved from the order as given, it would walk 1,400 m.
    const meters: Record<string, number> = {
      '01': 100,
      '02': 800,
      '03': 700,
      '04': Infinity,
      '12': 300,
      '13': 100,
      '14': 300,
      '23': 500,
      '24': 100,
      '34': 200,
    };
    const legMeters: LegMeters = (from, to) =>
      meters[numbersOf([from, to]).sort().join('')] ?? 0;
    const loop = closeLoop(alongRoad(5), {
      legMeters,
      fits: upTo(1300),
      maxReturnMeters: 500,
    });
    expect(walkingMeters(loop, legMeters)).toBe(1300);
  });
});

describe('roundTrips', () => {
  const near = onEquator([
    [0, 0],
    [0, 100],
    [100, 100],
    [100, 20],
  ]);

  it('keeps the round trips whose way back is at most maxReturnMeters', () => {
    const within = (maxReturnMeters: number) =>
      roundTrips(near, { ...anyLength, maxReturnMeters, minCaches: 4 });
    expect(within(80).map(numbersOf)).toEqual([[3, 0, 1, 2]]);
    expect(within(79)).toEqual([]);
  });

  it('cuts a road so that each walk out along it and back fits', () => {
    // Five caches 100 m apart are 800 m out and back.
    const loops = roundTrips(alongRoad(10), {
      ...anyLength,
      fits: upTo(800),
      maxReturnMeters: 150,
      minCaches: 2,
    });
    expect(loops.map(numbersOf)).toEqual([
      [0, 2, 4, 3, 1],
      [5, 7, 9, 8, 6],
    ]);
  });

  it('asks with the number of caches, and closes a lone cache too', () => {
    const loops = roundTrips(alongRoad(3), {
      ...anyLength,
      fits: (walkMeters, cacheCount) => walkMeters <= 200 && cacheCount <= 2,
      minCaches: 1,
    });
    expect(loops.map(numbersOf)).toEqual([[0, 1], [2]]);
  });

  it('cuts at a gap no path crosses, and keeps the walks beyond it', () => {
    const road = alongRoad(12);
    const isPastGap = (cache: Geocache) => numbersOf([cache])[0] >= 3;
    const legMeters: LegMeters = (from, to) =>
      isPastGap(from) === isPastGap(to) ? straight(from, to) : Infinity;
    const loops = roundTrips(road, {
      legMeters,
      fits: upTo(1600),
      maxReturnMeters: 250,
      minCaches: 3,
    });
    expect(loops.map((loop) => numbersOf(loop).sort((a, b) => a - b))).toEqual([
      [0, 1, 2],
      [3, 4, 5, 6, 7, 8, 9, 10, 11],
    ]);
  });

  it('takes no cache twice, keeps the limits, and leads along any road without a leg over two gaps or maxReturnMeters', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 60 }),
        fc.integer({ min: 100, max: 900 }),
        fc.integer({ min: 400, max: 6000 }),
        (count, maxReturnMeters, maxWalkMeters) => {
          const loops = roundTrips(alongRoad(count), {
            legMeters: straight,
            fits: upTo(maxWalkMeters),
            maxReturnMeters,
            minCaches: 2,
          });
          const used = loops.flatMap(codesOf);
          expect(new Set(used).size).toBe(used.length);
          for (const loop of loops) {
            expect(walkingMeters(loop, straight)).toBeLessThanOrEqual(
              maxWalkMeters,
            );
            expect(longestLeg(loop, straight)).toBeLessThanOrEqual(
              Math.max(200, maxReturnMeters),
            );
          }
        },
      ),
    );
  });
});
