import { describe, expect, it } from 'vitest';

import type { Trail } from '../trails/types';
import { followTrail, type OpenedTrail } from './followTrail';
import { makeCache, makeTrail } from './ui.test-support';

const trailOf = (id: string, codes: readonly string[]): Trail =>
  makeTrail({ id, caches: codes.map((code) => makeCache({ code })) });

const CODES = ['GCF1', 'GCF2', 'GCF3', 'GCF4', 'GCF5', 'GCF6'];
const OPENED: OpenedTrail = { trailId: 'opened', codes: CODES };

const OTHER = trailOf('other', ['GCG1', 'GCG2', 'GCG3']);

describe('followTrail', () => {
  it('keeps the trail with the same id, even beside one sharing more caches', () => {
    const sameId = trailOf('opened', ['GCF1', 'GCG4']);
    const larger = trailOf('larger', CODES.slice(1));
    expect(followTrail([larger, sameId], OPENED)).toEqual({
      kind: 'open',
      trail: sameId,
      rank: 2,
    });
  });

  it('follows the caches when one has left and the id with it', () => {
    const successor = trailOf('opened-1', CODES.slice(1));
    expect(followTrail([OTHER, successor], OPENED)).toEqual({
      kind: 'open',
      trail: successor,
      rank: 2,
    });
  });

  it('goes with the larger part of a split trail', () => {
    const small = trailOf('small', CODES.slice(0, 2));
    const large = trailOf('large', CODES.slice(2));
    expect(followTrail([small, large], OPENED)).toMatchObject({
      trail: large,
      rank: 2,
    });
    expect(followTrail([large, small], OPENED)).toMatchObject({
      trail: large,
      rank: 1,
    });
  });

  it('takes the best ranked of equal parts, even when each holds less than half', () => {
    const parts = [0, 2, 4].map((from) =>
      trailOf(`part-${from}`, CODES.slice(from, from + 2)),
    );
    expect(followTrail([OTHER, ...parts], OPENED)).toMatchObject({
      trail: parts[0],
      rank: 2,
    });
  });

  it('follows a trail that joined a longer one, from half of its caches on', () => {
    const neighbours = ['GCG4', 'GCG5', 'GCG6', 'GCG7'];
    const withHalf = trailOf('joined', [...CODES.slice(0, 3), ...neighbours]);
    expect(followTrail([withHalf], OPENED)).toMatchObject({ trail: withHalf });
    const withLess = trailOf('joined', [...CODES.slice(0, 2), ...neighbours]);
    expect(followTrail([withLess], OPENED)).toEqual({ kind: 'gone' });
  });

  it('is gone when no trail holds any of its caches', () => {
    expect(followTrail([OTHER], OPENED)).toEqual({ kind: 'gone' });
    expect(followTrail([], OPENED)).toEqual({ kind: 'gone' });
  });
});
