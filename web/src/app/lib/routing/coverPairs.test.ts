import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { Geocache } from '../geocache/types';
import { eastwardChain, makeCache } from '../trails/trails.test-support';
import { BATCH_SIZE, coverPairs, filledUp, type Pair } from './coverPairs';
import { MAX_REQUESTS } from './requestPolicy';

const row: Geocache[] = eastwardChain(
  { latitude: 48, longitude: 11 },
  { count: 200, spacingMeters: 100 },
).map((position, index) =>
  makeCache({ code: `GCC${String(index).padStart(3, '0')}`, ...position }),
);

const pairsAt = (indices: readonly (readonly [number, number])[]): Pair[] =>
  indices.map(([from, to]) => [row[from], row[to]]);

const indicesOf = (batches: readonly (readonly Geocache[])[]): number[][] =>
  batches.map((batch) => batch.map((cache) => row.indexOf(cache)));

/** A line of size caches from start on, each needing a route to the next. */
const lineFrom = (start: number, size: number): [number, number][] =>
  Array.from({ length: size - 1 }, (_, index) => [
    start + index,
    start + index + 1,
  ]);

describe('coverPairs', () => {
  it('needs no batch for no pair', () => {
    expect(coverPairs([], MAX_REQUESTS)).toEqual([]);
  });

  it('starts with the first pair, and puts unrelated pairs into the same batch', () => {
    expect(
      indicesOf(
        coverPairs(
          pairsAt([
            [7, 3],
            [20, 21],
          ]),
          MAX_REQUESTS,
        ),
      ),
    ).toEqual([[7, 3, 20, 21]]);
  });

  it('adds the cache closing the most pairs next, the first to join on a tie', () => {
    expect(
      indicesOf(
        coverPairs(
          pairsAt([
            [0, 1],
            [0, 2],
            [0, 3],
            [1, 3],
            [4, 3],
          ]),
          MAX_REQUESTS,
        ),
      ),
    ).toEqual([[0, 1, 3, 2, 4]]);
  });

  it('holds a batch to BATCH_SIZE caches, and leaves only what it did not answer for the next', () => {
    expect(
      indicesOf(coverPairs(pairsAt(lineFrom(0, BATCH_SIZE + 1)), MAX_REQUESTS)),
    ).toEqual([
      Array.from({ length: BATCH_SIZE }, (_, index) => index),
      [BATCH_SIZE - 1, BATCH_SIZE],
    ]);
  });

  it('fills the last two places with a whole pair, but never the last one with a lone cache', () => {
    const next: [number, number] = [100, 101];
    expect(
      indicesOf(
        coverPairs(
          pairsAt([...lineFrom(0, BATCH_SIZE - 2), next]),
          MAX_REQUESTS,
        ),
      ),
    ).toHaveLength(1);
    const [first, second] = indicesOf(
      coverPairs(pairsAt([...lineFrom(0, BATCH_SIZE - 1), next]), MAX_REQUESTS),
    );
    expect(first).toHaveLength(BATCH_SIZE - 1);
    expect(second).toEqual(next);
  });

  it('stops at the most batches asked for, the same ones as without a limit', () => {
    const pairs = pairsAt(lineFrom(0, 3 * BATCH_SIZE));
    const all = coverPairs(pairs, MAX_REQUESTS);
    expect(all.length).toBeGreaterThan(2);
    expect(coverPairs(pairs, 2)).toEqual(all.slice(0, 2));
  });

  it('puts every pair into a batch of 2 to BATCH_SIZE caches, none of them twice', () => {
    const index = fc.nat({ max: 119 });
    fc.assert(
      fc.property(
        fc.array(
          fc.tuple(index, index).filter(([from, to]) => from !== to),
          { maxLength: 600, size: 'max' },
        ),
        (indices) => {
          const batches = indicesOf(coverPairs(pairsAt(indices), MAX_REQUESTS));
          for (const batch of batches) {
            expect(batch.length).toBeGreaterThanOrEqual(2);
            expect(batch.length).toBeLessThanOrEqual(BATCH_SIZE);
            expect(new Set(batch).size).toBe(batch.length);
          }
          const members = batches.map((batch) => new Set(batch));
          for (const [from, to] of indices)
            expect(
              members.some((batch) => batch.has(from) && batch.has(to)),
            ).toBe(true);
        },
      ),
      { numRuns: 50 },
    );
  });
});

describe('filledUp', () => {
  it('adds the nearest other caches, the nearest first, up to BATCH_SIZE', () => {
    const [filled] = indicesOf([filledUp([row[0], row[199]], row)]);
    expect(filled).toHaveLength(BATCH_SIZE);
    expect(filled.slice(0, 2)).toEqual([0, 199]);
    const steps = filled.map((index) => Math.min(index, 199 - index));
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(new Set(filled).size).toBe(BATCH_SIZE);
  });

  it('adds what there is where the caches run out', () => {
    expect(indicesOf([filledUp([row[2], row[1]], row.slice(0, 5))])).toEqual([
      [2, 1, 0, 3, 4],
    ]);
  });

  it('leaves a full batch as it is', () => {
    const full = row.slice(0, BATCH_SIZE);
    expect(filledUp(full, row)).toBe(full);
  });
});
