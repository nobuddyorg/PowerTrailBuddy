import type { Coordinates } from '../geocache/types';

export interface WalkLimits<T> {
  /** Whether a walk of this many metres, way back included, and caches is short enough. */
  fits: (walkMeters: number, cacheCount: number) => boolean;
  /** Walking meters from one point to the next. */
  legMeters: (from: T, to: T) => number;
}

/** Greedy consecutive walks that fit, way back included; a lone cache is always a walk. */
export function splitWalks<T extends Coordinates>(
  ordered: readonly T[],
  { fits, legMeters }: WalkLimits<T>,
): T[][] {
  if (ordered.length === 0) return [];
  const walks: T[][] = [[ordered[0]]];
  let walkAlongMeters = 0;
  for (const point of ordered.slice(1)) {
    const walk = walks[walks.length - 1];
    const extendedAlongMeters =
      walkAlongMeters + legMeters(walk[walk.length - 1], point);
    if (
      fits(extendedAlongMeters + legMeters(point, walk[0]), walk.length + 1)
    ) {
      walk.push(point);
      walkAlongMeters = extendedAlongMeters;
    } else {
      walks.push([point]);
      walkAlongMeters = 0;
    }
  }
  return walks;
}
