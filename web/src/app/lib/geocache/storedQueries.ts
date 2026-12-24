import { compareCodes } from '../trails/compareCodes';
import type { Geocache } from './types';

/** One imported query, as the caches it delivered tell of it. */
export interface StoredQuery {
  source: string;
  cacheCount: number;
  /** The caches no other query lists: what goes when this one is removed. */
  ownCacheCount: number;
  /** The name of the cache with the smallest code: a Pocket Query's own name is only a number. */
  exampleName: string;
}

/** Every query the caches name, sorted; caches stored before queries were kept name none. */
export function storedQueries(caches: readonly Geocache[]): StoredQuery[] {
  const bySource = new Map<string, Geocache[]>();
  for (const cache of caches) {
    for (const source of cache.sources) {
      const listed = bySource.get(source) ?? [];
      listed.push(cache);
      bySource.set(source, listed);
    }
  }
  return [...bySource]
    .sort(([a], [b]) => compareCodes(a, b))
    .map(([source, listed]) => {
      const [first] = [...listed].sort((a, b) => compareCodes(a.code, b.code));
      return {
        source,
        cacheCount: listed.length,
        ownCacheCount: listed.filter((cache) => cache.sources.length === 1)
          .length,
        exampleName: first.name,
      };
    });
}
