import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { Coordinates } from '../geocache/types';
import { distanceMeters } from './geo';
import { splitWalks, type WalkLimits } from './splitWalks';
import { eastwardChain, pointsNear } from './trails.test-support';

type Leg = (from: Coordinates, to: Coordinates) => number;

const straightTimes =
  (detourFactor: number): Leg =>
  (from, to) =>
    distanceMeters(from, to) * detourFactor;

/** Fits while the walk, way back included, is at most maxWalkMeters, however many caches. */
const withinMeters =
  (maxWalkMeters: number): WalkLimits<Coordinates>['fits'] =>
  (walkMeters) =>
    walkMeters <= maxWalkMeters;

/** The walk's legs and the way back, each as legMeters counts it. */
function walkMeters(walk: readonly Coordinates[], legMeters: Leg): number {
  return walk.reduce(
    (total, point, index) =>
      total + legMeters(point, walk[(index + 1) % walk.length]),
    0,
  );
}

const START = { latitude: 51, longitude: 7 };
const chain = eastwardChain(START, { count: 6, spacingMeters: 100 });

/** Points due east of START, this many metres from it. */
function atMeters(offsets: readonly number[]): Coordinates[] {
  return offsets.map(
    (meters) => eastwardChain(START, { count: 2, spacingMeters: meters })[1],
  );
}

/** Which offsets each walk holds: the walks found in a chain of these offsets. */
function walksAt(
  offsets: readonly number[],
  { maxWalkMeters, minCaches }: { maxWalkMeters: number; minCaches: number },
): number[][] {
  const points = atMeters(offsets);
  return splitWalks(points, {
    fits: withinMeters(maxWalkMeters),
    legMeters: straightTimes(1),
    minCaches,
  }).map((walk) => walk.map((point) => offsets[points.indexOf(point)]));
}

describe('splitWalks', () => {
  it('returns nothing for nothing', () => {
    expect(walksAt([], { maxWalkMeters: 1000, minCaches: 1 })).toEqual([]);
  });

  it('keeps a path that fits in one walk', () => {
    expect(
      splitWalks(chain, {
        fits: withinMeters(10_000),
        legMeters: straightTimes(1.3),
        minCaches: 1,
      }),
    ).toEqual([chain]);
  });

  it('counts the way back to the start and the detour factor', () => {
    // Out 300 m and back 300 m is 600 m straight; 900 m with a detour factor of 1.5.
    const split = (maxWalkMeters: number) =>
      splitWalks(chain, {
        fits: withinMeters(maxWalkMeters),
        legMeters: straightTimes(1.5),
        minCaches: 1,
      });
    expect(split(901)).toEqual([chain.slice(0, 4), chain.slice(4)]);
    expect(split(899)).toEqual([chain.slice(0, 3), chain.slice(3)]);
  });

  it('asks with the number of caches the walk would hold', () => {
    expect(
      splitWalks(chain.slice(0, 5), {
        fits: (_walkMeters, cacheCount) => cacheCount <= 2,
        legMeters: straightTimes(1),
        minCaches: 1,
      }),
    ).toEqual([chain.slice(0, 2), chain.slice(2, 4), chain.slice(4, 5)]);
  });

  it('leaves out caches too far apart to make a walk of minCaches', () => {
    expect(walksAt([0, 100, 200], { maxWalkMeters: 10, minCaches: 2 })).toEqual(
      [],
    );
    expect(
      walksAt([0, 1000, 1100, 1200], { maxWalkMeters: 400, minCaches: 3 }),
    ).toEqual([[1000, 1100, 1200]]);
  });

  it('cuts sooner, so the last caches make a walk rather than being left over', () => {
    // Five fit in 800 m; cut there, the last two would be too few.
    expect(
      walksAt([0, 100, 200, 300, 400, 500, 600], {
        maxWalkMeters: 800,
        minCaches: 3,
      }).map((walk) => walk.length),
    ).toEqual([4, 3]);
  });

  it('leaves over a few caches rather than breaking a full walk in two', () => {
    // A second walk would add one cache, not over half of minCaches; the farther end is left out.
    expect(
      walksAt([0, 100, 200, 300, 400, 550], {
        maxWalkMeters: 900,
        minCaches: 3,
      }),
    ).toEqual([[0, 100, 200, 300, 400]]);
    expect(
      walksAt([0, 150, 250, 350, 450, 550], {
        maxWalkMeters: 900,
        minCaches: 3,
      }),
    ).toEqual([[150, 250, 350, 450, 550]]);
  });

  it('cuts at the longest gap where the same caches make as few walks', () => {
    expect(
      walksAt([0, 100, 200, 450, 550, 650], {
        maxWalkMeters: 1000,
        minCaches: 2,
      }),
    ).toEqual([
      [0, 100, 200],
      [450, 550, 650],
    ]);
  });

  it('cuts up to 25 caches short of the longest walk, for a gap worth it', () => {
    // At most 30 caches a walk: only the first five before the gap leave 30 beyond it.
    const offsets = Array.from({ length: 35 }, (_, index) =>
      index < 5 ? index * 10 : 1000 + index * 10,
    );
    expect(
      splitWalks(atMeters(offsets), {
        fits: (_walkMeters, cacheCount) => cacheCount <= 30,
        legMeters: straightTimes(1),
        minCaches: 5,
      }).map((walk) => walk.length),
    ).toEqual([5, 30]);
  });

  it('takes in caches on the way back past a stretch whose way back is too long', () => {
    // Out and round: the third point's routed way back is long, the fourth's is short again.
    const [first, second, third, fourth] = chain;
    const legMeters: Leg = (from, to) =>
      from === third && to === first ? 1000 : 100;
    expect(
      splitWalks([first, second, third, fourth], {
        fits: withinMeters(500),
        legMeters,
        minCaches: 2,
      }),
    ).toEqual([[first, second, third, fourth]]);
  });

  it('never cuts where the routed way back is too long, though a longer walk fits', () => {
    // Four and three, or three and four, would hold all seven, but neither four has a way back.
    const seven = eastwardChain(START, { count: 7, spacingMeters: 100 });
    const legMeters: Leg = (from, to) =>
      (from === seven[3] && to === seven[0]) ||
      (from === seven[6] && to === seven[3])
        ? 1000
        : distanceMeters(from, to);
    expect(
      splitWalks(seven, { fits: withinMeters(810), legMeters, minCaches: 3 }),
    ).toEqual([seven.slice(0, 5)]);
  });

  it('measures only the ways back of a bounded number of cuts per cache', () => {
    const count = 1000;
    let measured = 0;
    splitWalks(eastwardChain(START, { count, spacingMeters: 10 }), {
      fits: withinMeters(5000),
      legMeters: (from, to) => {
        measured++;
        return distanceMeters(from, to);
      },
      minCaches: 10,
    });
    // Every cut that fits would be about 200 a cache.
    expect(measured).toBeLessThan(count * 80);
  });
});

/** The best score, two a cache less minCaches a walk, and its fewest whole metres, over every way to cut. */
function bestByTrying(
  path: readonly Coordinates[],
  limits: WalkLimits<Coordinates>,
): { score: number; meters: number } {
  if (path.length === 0) return { score: 0, meters: 0 };
  const plans = [bestByTrying(path.slice(1), limits)];
  for (let count = limits.minCaches; count <= path.length; count++) {
    const meters = walkMeters(path.slice(0, count), limits.legMeters);
    if (!limits.fits(meters, count)) continue;
    const rest = bestByTrying(path.slice(count), limits);
    plans.push({
      score: rest.score + 2 * count - limits.minCaches,
      meters: rest.meters + Math.round(meters),
    });
  }
  return plans.reduce((best, plan) =>
    plan.score > best.score ||
    (plan.score === best.score && plan.meters < best.meters)
      ? plan
      : best,
  );
}

describe('splitWalks, for random ordered paths', () => {
  const anyLimits = fc
    .record({
      maxWalkMeters: fc.integer({ min: 0, max: 8000 }),
      detourFactor: fc.double({ min: 1, max: 2, noNaN: true }),
      minCaches: fc.integer({ min: 1, max: 4 }),
    })
    .map(({ maxWalkMeters, detourFactor, minCaches }) => ({
      // Half a metre off whole ones, as far as rounding goes: no walk is as long as the limit.
      fits: withinMeters(maxWalkMeters + 0.5),
      legMeters: straightTimes(detourFactor),
      minCaches,
    }));

  it('keeps the order, each walk within the limits and no cache twice', () => {
    const anyPath = pointsNear({
      minLength: 0,
      maxLength: 40,
      spanMeters: 3000,
    });
    fc.assert(
      fc.property(anyPath, anyLimits, (path, limits) => {
        const walks = splitWalks(path, limits);
        const positions = walks.flat().map((point) => path.indexOf(point));
        expect(positions).toEqual(
          [...new Set(positions)].sort((a, b) => a - b),
        );
        for (const walk of walks) {
          const start = path.indexOf(walk[0]);
          expect(walk).toEqual(path.slice(start, start + walk.length));
          expect(walk.length).toBeGreaterThanOrEqual(limits.minCaches);
          expect(
            limits.fits(walkMeters(walk, limits.legMeters), walk.length),
          ).toBe(true);
        }
      }),
    );
  });

  it('is the best of every way to cut a short path', () => {
    const anyPath = pointsNear({
      minLength: 0,
      maxLength: 9,
      spanMeters: 1000,
    });
    fc.assert(
      fc.property(anyPath, anyLimits, (path, limits) => {
        const walks = splitWalks(path, limits);
        const score = walks.reduce(
          (total, walk) => total + 2 * walk.length - limits.minCaches,
          0,
        );
        const meters = walks.reduce(
          (total, walk) =>
            total + Math.round(walkMeters(walk, limits.legMeters)),
          0,
        );
        expect({ score, meters }).toEqual(bestByTrying(path, limits));
      }),
    );
  });
});
