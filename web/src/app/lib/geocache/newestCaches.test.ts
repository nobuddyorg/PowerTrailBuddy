import { describe, expect, it } from 'vitest';

import { syntheticCache } from './gpx.test-support';
import {
  newestCaches,
  newestParking,
  type ListedCache,
  type QueryRun,
} from './newestCaches';

interface GivenRun extends QueryRun {
  /** The numbers of its caches. */
  lists: number[];
}

/** What importing these runs together leaves, as `<code> <run's date>` with the queries that keep it. */
function imported(runs: readonly GivenRun[]) {
  const caches: ListedCache[] = runs.flatMap(({ source, writtenAt, lists }) =>
    lists.map((number) => ({
      cache: syntheticCache(number, { name: String(writtenAt), sources: [] }),
      run: { source, writtenAt },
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

  it('keeps a cache another query lists, for that query alone, with the newest details of all', () => {
    const at = (writtenAt: number) => ({
      source: '222',
      writtenAt,
      lists: [1],
    });
    expect(imported([older, newer, at(0)])).toContain(`${code(1)} 1 222`);
    expect(imported([at(0), newer, older])).toContain(`${code(1)} 1 222`);
    expect(imported([older, newer, at(2)])).toContain(`${code(1)} 2 222`);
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

it("prefers a file without a date to an older run's details, not to a newer run's listed after it", () => {
  const undated = { source: 'area', writtenAt: NaN, lists: [1] };
  const both = (details: number) => [`${code(1)} ${details} 111+area`];
  const run = (writtenAt: number) => ({ source: '111', writtenAt, lists: [1] });
  expect(imported([undated, run(2), run(1)])).toEqual([
    `${code(1)} 2 111+area`,
  ]);
  expect(imported([run(2), undated, run(1)])).toEqual(both(NaN));
  expect(imported([run(1), run(2), undated])).toEqual(both(NaN));
});

it("knows a Pocket Query by its number with the query's name after it", () => {
  const runs = (source: string) => [
    { source, writtenAt: 1, lists: [1, 2] },
    { source, writtenAt: 2, lists: [2] },
  ];
  expect(imported(runs('26071826_taunus'))).toHaveLength(1);
  expect(imported(runs('7061074_taunus-wpts'))).toHaveLength(1);
  expect(imported(runs('202607180_taunus'))).toHaveLength(1);
  expect(imported(runs('20260718'))).toHaveLength(1);
  expect(imported(runs('20543210_taunus'))).toHaveLength(1);
  expect(imported(runs('20264918_taunus'))).toHaveLength(1);
  expect(imported(runs('49072026_taunus'))).toHaveLength(1);
  expect(imported(runs('18492026_taunus'))).toHaveLength(1);
  expect(imported(runs('26071826 taunus'))).toHaveLength(2);
  expect(imported(runs('26071826_'))).toHaveLength(2);
  expect(imported(runs('a26071826_taunus'))).toHaveLength(2);
});

it('takes a date in front of a name for no number of a query', () => {
  for (const source of [
    '20260718_taunus',
    '19991231_taunus',
    '18072026_taunus',
    '31121999_taunus',
    '260718_taunus',
  ])
    expect(
      imported([
        { source, writtenAt: 1, lists: [1] },
        { source, writtenAt: 2, lists: [2] },
      ]),
    ).toHaveLength(2);
});

describe('newestParking', () => {
  const area = (name: string) => ({ name, latitude: 1, longitude: 2 });
  const parking = (source: string, writtenAt: number) => ({
    area: area(`PK${writtenAt}`),
    run: { source, writtenAt },
  });
  const kept = (...listed: ReturnType<typeof parking>[]) =>
    newestParking(
      listed,
      listed.map(({ run }) => run),
    ).map(({ name }) => name);

  it("leaves out the areas of a Pocket Query's older waypoints file", () => {
    expect(kept(parking('111-wpts', 1), parking('111-wpts', 2))).toEqual([
      'PK2',
    ]);
    expect(kept(parking('111-wpts', 2), parking('111-wpts', 1))).toEqual([
      'PK2',
    ]);
  });

  it('keeps those of another query, of its own caches file, and of any other name', () => {
    expect(kept(parking('111-wpts', 1), parking('222-wpts', 2))).toHaveLength(
      2,
    );
    expect(kept(parking('111-wpts', 1), parking('111', 2))).toHaveLength(2);
    expect(kept(parking('tour-wpts', 1), parking('tour-wpts', 2))).toHaveLength(
      2,
    );
    expect(kept(parking('111-wpts2', 1), parking('111-wpts2', 2))).toHaveLength(
      2,
    );
  });
});
