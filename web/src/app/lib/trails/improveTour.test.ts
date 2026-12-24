import { describe, expect, it } from 'vitest';

import { improvePath, improveTour, passingFirst } from './improveTour';
import { randomSequence } from './trails.test-support';

type Spot = readonly [east: number, north: number];

/** Straight-line meters between spots, every other spot near, in no particular order. */
function searchOver(spots: readonly Spot[], maxSteps = 1_000_000) {
  return {
    metersBetween: (from: number, to: number) =>
      Math.hypot(spots[from][0] - spots[to][0], spots[from][1] - spots[to][1]),
    nearest: spots.map((_, spot) =>
      spots.map((__, other) => other).filter((other) => other !== spot),
    ),
    maxSteps,
  };
}

const inOrder = (spots: readonly Spot[]) => spots.map((_, spot) => spot);

function pathLength(order: readonly number[], spots: readonly Spot[]): number {
  const { metersBetween } = searchOver(spots);
  return order
    .slice(1)
    .reduce((total, to, index) => total + metersBetween(order[index], to), 0);
}

function tourLength(order: readonly number[], spots: readonly Spot[]): number {
  return pathLength([...order, order[0]], spots);
}

/** Both by trying every order: fine for a handful of spots. */
function shortest(
  spots: readonly Spot[],
  lengthOf: (order: readonly number[], spots: readonly Spot[]) => number,
): number {
  const extend = (order: readonly number[]): number =>
    order.length === spots.length
      ? lengthOf(order, spots)
      : Math.min(
          ...inOrder(spots)
            .filter((spot) => !order.includes(spot))
            .map((spot) => extend([...order, spot])),
        );
  return extend([]);
}

function randomSpots(count: number, seed: number): Spot[] {
  const random = randomSequence(seed);
  return Array.from(
    { length: count },
    () => [random() * 1000, random() * 1000] as const,
  );
}

describe('improveTour', () => {
  it('keeps up to three points one round trip through each', () => {
    const spots = randomSpots(3, 1);
    const sorted = (order: number[]) => [...order].sort((x, y) => x - y);
    expect(improveTour([], searchOver([]))).toEqual([]);
    expect(improveTour([0], searchOver(spots.slice(0, 1)))).toEqual([0]);
    expect(sorted(improveTour([0, 1], searchOver(spots.slice(0, 2))))).toEqual([
      0, 1,
    ]);
    expect(sorted(improveTour([0, 1, 2], searchOver(spots)))).toEqual([
      0, 1, 2,
    ]);
  });

  it('makes no move that saves a millimeter or less', () => {
    const saving = (meters: number) => ({
      metersBetween: (from: number, to: number) =>
        Math.min(from, to) === 0 && Math.max(from, to) === 1 ? meters : 0,
      nearest: [
        [1, 2, 3],
        [0, 2, 3],
        [0, 1, 3],
        [0, 1, 2],
      ],
      maxSteps: 1000,
    });
    expect(improveTour([0, 1, 2, 3], saving(0.001))).toEqual([0, 1, 2, 3]);
    expect(improveTour([0, 1, 2, 3], saving(0.002))).not.toEqual([0, 1, 2, 3]);
  });

  it('counts a step for each move it measures and each pair it turns round', () => {
    const spots = randomSpots(24, 11);
    const final =
      '3,14,17,2,22,16,7,12,1,20,9,5,6,8,10,11,0,13,19,15,4,21,18,23';
    expect(improveTour(inOrder(spots), searchOver(spots)).join()).toBe(final);
    // Any step counted twice, or not at all, moves where the last improvement falls.
    expect(
      improveTour(inOrder(spots), searchOver(spots, 2687)).join(),
    ).not.toBe(final);
    expect(improveTour(inOrder(spots), searchOver(spots, 2688)).join()).toBe(
      final,
    );
  });

  it('uncrosses a square', () => {
    const square: Spot[] = [
      [0, 0],
      [50, 50],
      [50, 0],
      [0, 50],
    ];
    expect(
      tourLength(improveTour([0, 1, 2, 3], searchOver(square)), square),
    ).toBe(200);
  });

  it('changes nothing without steps to spend', () => {
    const spots = randomSpots(20, 4);
    expect(improveTour(inOrder(spots), searchOver(spots, 0))).toEqual(
      inOrder(spots),
    );
  });

  it('finds the shortest tour of seven points, where 2-opt alone may stop at a longer one', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const spots = randomSpots(7, seed);
      expect(
        tourLength(improveTour(inOrder(spots), searchOver(spots)), spots),
      ).toBeCloseTo(shortest(spots, tourLength), 6);
    }
  });
});

describe('improvePath', () => {
  it('finds the shortest path through seven points, both ends free', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const spots = randomSpots(7, seed);
      expect(
        pathLength(improvePath(inOrder(spots), searchOver(spots)), spots),
      ).toBeCloseTo(shortest(spots, pathLength), 6);
    }
  });

  it('visits a side branch on the way, which 2-opt alone leaves for the end', () => {
    // A road going east with a dead end of three caches north of its middle.
    const spots: Spot[] = [
      ...Array.from({ length: 20 }, (_, index): Spot => [index * 160, 0]),
      ...[1, 2, 3].map((index): Spot => [1600, index * 160]),
    ];
    const improved = improvePath(inOrder(spots), searchOver(spots));
    // Straight on past the branch and back to it is 5,440 m; in and out on the way is about 3,850 m.
    expect(pathLength(improved, spots)).toBeLessThan(3900);
  });

  it('turns the start of the path round by a single move, as nothing leads to it', () => {
    const line: Spot[] = [
      [0, 0],
      [100, 0],
      [200, 0],
      [300, 0],
    ];
    expect(improvePath([1, 0, 2, 3], searchOver(line, 4))).toEqual([
      0, 1, 2, 3,
    ]);
  });

  it('still walks the way given', () => {
    const line = randomSpots(9, 3).map(([east], index): Spot => [
      index * 100,
      east / 100,
    ]);
    const crossed = [0, 1, 5, 4, 3, 2, 6, 7, 8];
    expect(improvePath(crossed, searchOver(line))).toEqual(inOrder(line));
    expect(improvePath([...crossed].reverse(), searchOver(line))).toEqual(
      inOrder(line).reverse(),
    );
  });

  it('gives the same path for the same input', () => {
    const spots = randomSpots(60, 8);
    expect(improvePath(inOrder(spots), searchOver(spots))).toEqual(
      improvePath(inOrder(spots), searchOver(spots)),
    );
  });

  it('leaves every point once, in no longer a path, wherever the steps run out', () => {
    const spots = randomSpots(40, 6);
    const given = pathLength(inOrder(spots), spots);
    for (const maxSteps of [1, 10, 50, 100, 200, 400, 800, 1600, 3200]) {
      const search = searchOver(spots, maxSteps);
      const order = improvePath(inOrder(spots), search);
      expect([...order].sort((a, b) => a - b)).toEqual(inOrder(spots));
      expect(pathLength(order, spots)).toBeLessThanOrEqual(given + 1e-6);
    }
  });
});

describe('passingFirst', () => {
  it('reverses an order only when it passes the later point first', () => {
    expect(passingFirst([3, 1, 2], { earlier: 3, later: 2 })).toEqual([
      3, 1, 2,
    ]);
    expect(passingFirst([3, 1, 2], { earlier: 2, later: 1 })).toEqual([
      2, 1, 3,
    ]);
    expect(passingFirst([3, 1, 2], { earlier: 1, later: 1 })).toEqual([
      3, 1, 2,
    ]);
  });
});
