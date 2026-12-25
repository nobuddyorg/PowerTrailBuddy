import { describe, expect, it } from 'vitest';

import { syntheticCache } from './gpx.test-support';
import { newestCaches, type DatedCache, type QueryRun } from './newestCaches';

interface GivenRun extends QueryRun {
  /** The numbers of its caches. */
  lists: number[];
}

/** What importing these runs together leaves, as `<code> <run's date>` with the queries that keep it. */
function imported(runs: readonly GivenRun[]) {
  const caches: DatedCache[] = runs.flatMap(({ source, writtenAt, lists }) =>
    lists.map((number) => ({
      cache: syntheticCache(number, {
        name: String(writtenAt),
        sources: [source],
      }),
      writtenAt,
    })),
  );
  return newestCaches(caches, runs).map(
    ({ code, name, sources }) => `${code} ${name} ${sources.join('+')}`,
  );
}

const code = (number: number) => syntheticCache(number).code;
const older = { source: '111', writtenAt: 1, lists: [1, 2] };
const newer = { source: '111', writtenAt: 3, lists: [2, 3] };

describe('newestCaches', () => {
  it('leaves out what only an older run of a Pocket Query lists, in either order', () => {
    const expected = [`${code(2)} 3 111`, `${code(3)} 3 111`];
    expect(imported([older, newer])).toEqual(expected);
    expect(imported([newer, older])).toEqual(expected);
    const middle = { ...older, writtenAt: 2, lists: [1, 4] };
    expect(imported([middle, newer, older])).toEqual(expected);
    expect(imported([older, newer, middle])).toEqual(expected);
  });

  it('counts a newer run without any cache too', () => {
    expect(imported([older, { ...newer, lists: [] }])).toEqual([]);
  });

  it('keeps a cache another query lists, for that query alone', () => {
    const other = { source: '222', writtenAt: 0, lists: [1] };
    expect(imported([older, newer, other])).toContain(`${code(1)} 0 222`);
  });

  it('keeps both runs when a date is missing or they are equal', () => {
    const codes = (runs: GivenRun[]) =>
      imported(runs).map((line) => line.split(' ')[0]);
    const all = [code(1), code(2), code(3)];
    expect(codes([older, { ...newer, writtenAt: NaN }])).toEqual(all);
    expect(codes([{ ...older, writtenAt: NaN }, newer])).toEqual(all);
    expect(codes([older, { ...newer, writtenAt: 1 }])).toEqual(all);
  });

  it("keeps both of two files the user numbered, which can be two areas, and any name that is not a query's number", () => {
    for (const source of ['taunus', '2026 spring', 'route 66']) {
      expect(
        imported([
          { ...older, source },
          { ...newer, source },
        ]),
      ).toHaveLength(3);
    }
  });
});
