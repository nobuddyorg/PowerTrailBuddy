import type { Coordinates } from '../geocache/types';
import { distanceMeters } from './geo';
import type { Trail } from './types';

export interface TrailStart {
  code: string;
  meters: number;
  /** The trail can start at any of its caches, so this is the nearest of them all. */
  anywhere: boolean;
}

/** Where to begin near `position`: at the nearest cache when the way back to the first is no longer than a normal step, else at the nearer end; the first on a tie. */
export function nearestStart(
  { caches, returnMeters }: Trail,
  { position, maxGapMeters }: { position: Coordinates; maxGapMeters: number },
): TrailStart {
  const anywhere = returnMeters <= maxGapMeters;
  const candidates = anywhere ? caches : [caches[0], caches[caches.length - 1]];
  const starts = candidates.map((cache) => ({
    code: cache.code,
    meters: distanceMeters(position, cache),
    anywhere,
  }));
  return starts.reduce(
    (best, start) => (start.meters < best.meters ? start : best),
    starts[0],
  );
}

/** Straight-line metres from `position` to the trail's nearest cache. */
export function distanceToTrail(trail: Trail, position: Coordinates): number {
  return Math.min(
    ...trail.caches.map((cache) => distanceMeters(position, cache)),
  );
}
