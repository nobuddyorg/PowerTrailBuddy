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

  it('faces the way it was opened when what is left is found from the other end', () => {
    const left = CODES.slice(1);
    const turned = trailOf('opened-1', left.toReversed());
    expect(followTrail([turned], OPENED)).toEqual({
      kind: 'open',
      trail: trailOf('opened-1', left),
      rank: 1,
    });
  });

  it('faces the way it was opened under the same id too, and leaves the trail given as it is', () => {
    const turned = trailOf('opened', CODES.toReversed());
    expect(followTrail([turned], OPENED)).toMatchObject({
      trail: trailOf('opened', CODES),
    });
    expect(turned).toEqual(trailOf('opened', CODES.toReversed()));
  });

  it('faces the way most of its caches did, whatever caches joined between them', () => {
    const joined = ['GCG1', 'GCF6', 'GCG2', 'GCF4', 'GCG3', 'GCF5', 'GCF3'];
    expect(followTrail([trailOf('joined', joined)], OPENED)).toMatchObject({
      trail: trailOf('joined', joined.toReversed()),
    });
  });

  it('stays as found when its caches run neither way more than the other', () => {
    const between = trailOf('between', ['GCF1', 'GCF3', 'GCF2']);
    expect(followTrail([between], OPENED)).toMatchObject({ trail: between });
  });

  it('is gone when no trail holds any of its caches', () => {
    expect(followTrail([OTHER], OPENED)).toEqual({ kind: 'gone' });
    expect(followTrail([], OPENED)).toEqual({ kind: 'gone' });
  });
});
