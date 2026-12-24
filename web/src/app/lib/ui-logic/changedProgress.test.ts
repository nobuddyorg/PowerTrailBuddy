import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { WalkState } from '../walk/walk';
import { changedProgress, type Progress } from './changedProgress';

const WALK: WalkState = {
  trailId: 'T',
  codes: ['GCA', 'GCB'],
  startedAt: '2026-05-01T08:00:00Z',
  outcomes: { GCA: { outcome: 'found', at: '2026-05-01T08:05:00Z' } },
  history: ['GCA'],
};
const SHOWN: Progress = {
  walk: WALK,
  locallyFound: new Set(['GCA', 'GCX']),
  ignored: new Set(['GCI']),
};

describe('changedProgress', () => {
  it('reports nothing when storage holds what is shown, in whatever order', () => {
    const stored: Progress = {
      walk: structuredClone(WALK),
      locallyFound: new Set(['GCX', 'GCA']),
      ignored: new Set(['GCI']),
    };
    expect(changedProgress(SHOWN, stored)).toEqual({});
  });

  it('reports a walk another window went on with, and that alone', () => {
    const walk: WalkState = {
      ...WALK,
      outcomes: {
        ...WALK.outcomes,
        GCB: { outcome: 'dnf', at: '2026-05-01T08:15:00Z' },
      },
      history: ['GCA', 'GCB'],
    };
    const changes = changedProgress(SHOWN, { ...SHOWN, walk });
    expect(changes).toEqual({ walk });
    expect(Object.keys(changes)).toEqual(['walk']);
  });

  it('names an ended walk as gone rather than leaving it out', () => {
    const changes = changedProgress(SHOWN, { ...SHOWN, walk: undefined });
    expect(Object.entries(changes)).toEqual([['walk', undefined]]);
  });

  it.each([
    ['one more', ['GCA', 'GCX', 'GCY']],
    ['one fewer', ['GCA']],
    ['another one', ['GCA', 'GCY']],
    ['none', []],
  ])('reports found marks with %s', (_, codes) => {
    const locallyFound = new Set(codes);
    const changes = changedProgress(SHOWN, { ...SHOWN, locallyFound });
    expect(Object.keys(changes)).toEqual(['locallyFound']);
    expect(changes.locallyFound).toBe(locallyFound);
  });

  it('reports ignored caches that changed', () => {
    const ignored = new Set(['GCJ']);
    const changes = changedProgress(SHOWN, { ...SHOWN, ignored });
    expect(Object.keys(changes)).toEqual(['ignored']);
    expect(changes.ignored).toBe(ignored);
  });

  it('turns what is shown into what is stored, once', () => {
    const codes = fc
      .array(fc.constantFrom('GCA', 'GCB', 'GCC'))
      .map((each) => new Set(each));
    const progress: fc.Arbitrary<Progress> = fc.record({
      walk: fc.constantFrom(undefined, WALK, { ...WALK, history: [] }),
      locallyFound: codes,
      ignored: codes,
    });
    fc.assert(
      fc.property(progress, progress, (shown, stored) => {
        const taken = { ...shown, ...changedProgress(shown, stored) };
        expect(taken).toEqual(stored);
        expect(changedProgress(taken, stored)).toEqual({});
      }),
    );
  });
});
