import { sourcesOf } from './mergeCaches';
import type { Geocache } from './types';

/** A cache as one document lists it, and when that document was written: NaN when it does not say. */
export interface DatedCache {
  cache: Geocache;
  writtenAt: number;
}

/** A GPX document as a run of a query. */
export interface QueryRun {
  source: string;
  writtenAt: number;
}

/** A Pocket Query's file is named by its number; any other name can be the user's own for two areas, `Taunus (1)` and `Taunus (2)`. */
const POCKET_QUERY_NAME = /^\d+$/;

/** Without what an older run of a Pocket Query lists, once the import holds a newer run of it, as when imported one after the other. */
function withoutOlderRuns(
  caches: readonly DatedCache[],
  runs: readonly QueryRun[],
): DatedCache[] {
  const newest = new Map<string, number>();
  for (const { source, writtenAt } of runs) {
    if (!POCKET_QUERY_NAME.test(source) || Number.isNaN(writtenAt)) continue;
    newest.set(source, Math.max(writtenAt, newest.get(source) ?? writtenAt));
  }
  return caches.filter(({ cache, writtenAt }) => {
    // Still one document's cache, so it names that document's query alone.
    const latest = newest.get(cache.sources[0]) ?? NaN;
    // NaN, an unknown date, is neither older nor newer.
    return Number.isNaN(writtenAt - latest) || writtenAt >= latest;
  });
}

/** Of one cache listed twice, the newer document's data, the later one's when they do not say, with the queries of both. */
function newerOf(present: DatedCache, incoming: DatedCache): DatedCache {
  // NaN, an unknown date, compares false.
  const newer = present.writtenAt > incoming.writtenAt ? present : incoming;
  const sources = sourcesOf(present.cache.sources, incoming.cache.sources);
  return { ...newer, cache: { ...newer.cache, sources } };
}

/** Each cache of an import once, as its newest document has it. */
export function newestCaches(
  caches: readonly DatedCache[],
  runs: readonly QueryRun[],
): Geocache[] {
  const byCode = new Map<string, DatedCache>();
  for (const incoming of withoutOlderRuns(caches, runs)) {
    const { code } = incoming.cache;
    const present = byCode.get(code);
    byCode.set(code, present ? newerOf(present, incoming) : incoming);
  }
  return [...byCode.values()].map(({ cache }) => cache);
}
