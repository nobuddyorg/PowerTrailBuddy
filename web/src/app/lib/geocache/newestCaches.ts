import { sourcesOf } from './mergeCaches';
import type { ParkingArea } from './parking';
import type { Geocache } from './types';

/** A GPX document as a run of a query, and when it was written: NaN when it does not say. */
export interface QueryRun {
  source: string;
  writtenAt: number;
}

/** A cache as one document lists it. */
export interface ListedCache {
  cache: Geocache;
  run: QueryRun;
}

/** A parking area as one document lists it. */
export interface ListedParking {
  area: ParkingArea;
  run: QueryRun;
}

/** A Pocket Query's files are named by its number, with its name after it if the user chose so. */
const POCKET_QUERY_NAME = /^\d+(?:_.+)?(?:-wpts)?$/;

/** Too short for the number of a query, or a date with the year first or last: a name of the user's own, who can have numbered two areas `Taunus (1)` and `Taunus (2)`. */
const OWN_NAME =
  /^(?:\d{1,6}|(?:19|20)\d\d[01]\d[0-3]\d|[0-3]\d[01]\d(?:19|20)\d\d)_/;

const isPocketQuery = (source: string) =>
  POCKET_QUERY_NAME.test(source) && !OWN_NAME.test(source);

/** Tells the older runs of a Pocket Query among the runs of one import, which the newer one replaces as when imported after them. */
function supersededAmong(
  runs: readonly QueryRun[],
): (run: QueryRun) => boolean {
  const newest = new Map<string, number>();
  for (const { source, writtenAt } of runs) {
    if (!isPocketQuery(source) || Number.isNaN(writtenAt)) continue;
    newest.set(source, Math.max(writtenAt, newest.get(source) ?? writtenAt));
  }
  // NaN, an unknown date, compares false.
  return ({ source, writtenAt }) => writtenAt < (newest.get(source) ?? NaN);
}

/** Of one cache listed twice, the newer document's data, the later one's when they do not say, with the queries of both. */
function newerOf(present: ListedCache, incoming: ListedCache): ListedCache {
  // NaN, an unknown date, compares false.
  const isOlder = present.run.writtenAt > incoming.run.writtenAt;
  const newer = isOlder ? present : incoming;
  const sources = sourcesOf(present.cache.sources, incoming.cache.sources);
  return { ...newer, cache: { ...newer.cache, sources } };
}

/** Each cache of an import once, as its newest document has it, with the queries whose newest run lists it; without any, it is gone. */
export function newestCaches(
  listed: readonly ListedCache[],
  runs: readonly QueryRun[],
): Geocache[] {
  const isSuperseded = supersededAmong(runs);
  const byCode = new Map<string, ListedCache>();
  // Superseded listings first: they keep no cache, their details count only by date, and never for being listed later.
  const supersededFirst = [...listed].sort(
    (one, other) =>
      Number(isSuperseded(other.run)) - Number(isSuperseded(one.run)),
  );
  for (const { cache, run } of supersededFirst) {
    const sources = isSuperseded(run) ? [] : [run.source];
    const incoming = { cache: { ...cache, sources }, run };
    const present = byCode.get(cache.code);
    byCode.set(cache.code, present ? newerOf(present, incoming) : incoming);
  }
  return [...byCode.values()]
    .map(({ cache }) => cache)
    .filter((cache) => cache.sources.length > 0);
}

/** The parking areas of an import, without what only an older run of a Pocket Query lists. */
export function newestParking(
  listed: readonly ListedParking[],
  runs: readonly QueryRun[],
): ParkingArea[] {
  const isSuperseded = supersededAmong(runs);
  return listed.filter(({ run }) => !isSuperseded(run)).map(({ area }) => area);
}
