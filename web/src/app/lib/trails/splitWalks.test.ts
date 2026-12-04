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

const chain = eastwardChain(
  { latitude: 51, longitude: 7 },
  { count: 6, spacingMeters: 100 },
);

describe('splitWalks', () => {
  it('returns nothing for nothing', () => {
    expect(
      splitWalks([], { fits: withinMeters(1000), legMeters: straightTimes(1) }),
    ).toEqual([]);
  });

  it('keeps a path that fits in one walk', () => {
    expect(
      splitWalks(chain, {
        fits: withinMeters(10_000),
        legMeters: straightTimes(1.3),
      }),
    ).toEqual([chain]);
  });

  it('counts the way back to the start and the detour factor', () => {
    // Out 300 m and back 300 m is 600 m straight; 900 m with a detour factor of 1.5.
    expect(
      splitWalks(chain, {
        fits: withinMeters(901),
        legMeters: straightTimes(1.5),
      }),
    ).toEqual([chain.slice(0, 4), chain.slice(4)]);
    expect(
      splitWalks(chain, {
        fits: withinMeters(899),
        legMeters: straightTimes(1.5),
      }),
    ).toEqual([chain.slice(0, 3), chain.slice(3, 6)]);
  });

  it('allows a walk exactly as long as the limit', () => {
    const limit = walkMeters(chain.slice(0, 3), straightTimes(1.3));
    expect(
      splitWalks(chain, {
        fits: withinMeters(limit),
        legMeters: straightTimes(1.3),
      }),
    ).toEqual([chain.slice(0, 3), chain.slice(3, 6)]);
  });

  it('starts each new walk with a fresh length', () => {
    // Two caches 100 m apart are 200 m there and back; three are 400 m.
    const limits = { fits: withinMeters(250), legMeters: straightTimes(1) };
    expect(splitWalks(chain, limits)).toEqual([
      chain.slice(0, 2),
      chain.slice(2, 4),
      chain.slice(4, 6),
    ]);
  });

  it('asks with the number of caches the walk would hold', () => {
    const atMostTwo = (_walkMeters: number, cacheCount: number) =>
      cacheCount <= 2;
    expect(
      splitWalks(chain.slice(0, 5), {
        fits: atMostTwo,
        legMeters: straightTimes(1),
      }),
    ).toEqual([chain.slice(0, 2), chain.slice(2, 4), chain.slice(4, 5)]);
  });

  it('makes a lone cache its own walk when even the next step is too long', () => {
    expect(
      splitWalks(chain.slice(0, 3), {
        fits: withinMeters(10),
        legMeters: straightTimes(1),
      }),
    ).toEqual([[chain[0]], [chain[1]], [chain[2]]]);
  });
});

describe('splitWalks, for random ordered paths', () => {
  const anyLimits = fc.record({
    maxWalkMeters: fc.double({ min: 0, max: 8000, noNaN: true }),
    legMeters: fc
      .double({ min: 1, max: 2, noNaN: true })
      .map((detourFactor) => straightTimes(detourFactor)),
  });
  const split = (
    path: Coordinates[],
    { maxWalkMeters, legMeters }: { maxWalkMeters: number; legMeters: Leg },
  ) => splitWalks(path, { fits: withinMeters(maxWalkMeters), legMeters });
  const anyPath = pointsNear({ minLength: 0, maxLength: 40, spanMeters: 3000 });

  it('cuts the path into consecutive pieces, losing and repeating nothing', () => {
    fc.assert(
      fc.property(anyPath, anyLimits, (path, limits) => {
        expect(split(path, limits).flat()).toEqual(path);
      }),
    );
  });

  it('keeps every walk within the limit unless it is a single cache', () => {
    fc.assert(
      fc.property(anyPath, anyLimits, (path, limits) => {
        for (const walk of split(path, limits)) {
          expect(
            walk.length === 1 ||
              walkMeters(walk, limits.legMeters) <= limits.maxWalkMeters,
          ).toBe(true);
        }
      }),
    );
  });

  it('is greedy: the next cache would have pushed each walk over the limit', () => {
    fc.assert(
      fc.property(anyPath, anyLimits, (path, limits) => {
        const walks = split(path, limits);
        walks.slice(0, -1).forEach((walk, index) => {
          const extended = [...walk, walks[index + 1][0]];
          expect(walkMeters(extended, limits.legMeters)).toBeGreaterThan(
            limits.maxWalkMeters,
          );
        });
      }),
    );
  });
});
