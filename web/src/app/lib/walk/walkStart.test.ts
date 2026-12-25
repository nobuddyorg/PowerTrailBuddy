import { describe, expect, it } from 'vitest';

import { makeCache, makeCaches, makeTrail } from '../ui-logic/ui.test-support';
import {
  beginAt,
  cachesOf,
  headFor,
  recordOutcome,
  reopenSkipped,
  startWalk,
  takeBackHeading,
  withoutOutcome,
  type WalkState,
} from './walk';

const AT = '2001-02-03T10:00:00.000Z';
const CACHES = makeCaches(3, 'GCS');
const [FIRST, SECOND] = CACHES;
const WALK = startWalk(makeTrail({ id: 'start', caches: CACHES }), AT);

const skip = (walk: WalkState, ...codes: string[]) =>
  codes.reduce((each, code) => recordOutcome(each, code, 'skipped', AT), walk);
const begun = skip(beginAt(WALK, FIRST), 'GCS1');

describe('beginAt', () => {
  it('keeps the cache a walk begins at, and moves it no more', () => {
    expect(begun.start).toBe(FIRST);
    expect(beginAt(begun, SECOND)).toBe(begun);
    expect(beginAt(beginAt(WALK, FIRST), SECOND).start).toBe(FIRST);
  });

  it('claims no start for a walk an older build began, nor without a cache', () => {
    const older = skip(WALK, 'GCS1');
    expect(beginAt(older, SECOND)).toBe(older);
    expect(beginAt(WALK, undefined)).toBe(WALK);
  });
});

describe('the start of a walk', () => {
  it('stays when a skipped first cache is walked to again, from the map or at the end', () => {
    const on = skip(begun, 'GCS2');
    const heading = headFor(on, 'GCS1');
    expect(heading.codes[0]).toBe('GCS2');
    expect(heading.start).toBe(FIRST);
    expect(takeBackHeading(heading, { before: on, code: 'GCS1' })).toEqual(on);

    const reopened = reopenSkipped(skip(on, 'GCS3'));
    expect(reopened.codes).toEqual(['GCS3', 'GCS2', 'GCS1']);
    expect(reopened.start).toBe(FIRST);
    const toFirst = headFor(reopened, 'GCS1');
    expect(toFirst.start).toBe(FIRST);
    expect(
      takeBackHeading(toFirst, { before: reopened, code: 'GCS1' }).start,
    ).toBe(FIRST);
    const last = recordOutcome(reopened, 'GCS3', 'found', AT);
    expect(withoutOutcome(last, 'GCS3').start).toBe(FIRST);
  });

  it('is open again when its skip is the only outcome and it is walked to again, until that is taken back', () => {
    const heading = headFor(begun, 'GCS1');
    expect(heading.start).toBeUndefined();
    const back = takeBackHeading(heading, { before: begun, code: 'GCS1' });
    expect(back).toEqual(begun);
  });

  it('is open again once its own outcome, the only one, is taken back', () => {
    expect(withoutOutcome(begun, 'GCS1')).toEqual(WALK);
    expect('start' in withoutOutcome(begun, 'GCS1')).toBe(false);
    expect(withoutOutcome(skip(begun, 'GCS2'), 'GCS1').start).toBe(FIRST);
    expect(begun.start).toBe(FIRST);
  });
});

it('finds the caches of the codes in their order, without the ones not imported', () => {
  const other = makeCache({ code: 'GCOTHER' });
  const byCode = new Map(
    [other, FIRST, SECOND].map((cache) => [cache.code, cache]),
  );
  expect(cachesOf(['GCS2', 'GCS3', 'GCS1'], byCode)).toEqual([SECOND, FIRST]);
});
