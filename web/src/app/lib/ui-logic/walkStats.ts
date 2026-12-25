import type { Coordinates, Geocache } from '../geocache/types';
import { distanceMeters } from '../trails/geo';
import { walkMinutes } from '../trails/scoreTrail';
import type { TrailSettings } from '../trails/types';
import { estimatedLegMeters, type LegMeters } from '../trails/walkingDistances';
import type { WalkState } from '../walk/walk';

/** Closer than this, the cache is in reach: time to look rather than to walk. */
export const CLOSE_METERS = 30;

/** Minutes still to go: from the walker through every remaining cache and back to the start, plus searching. */
export function remainingWalkMinutes({
  position,
  remaining,
  returnTo,
  legMeters,
  settings,
}: {
  position?: Coordinates;
  remaining: readonly Geocache[];
  /** Undefined only for a walk without a cache left. */
  returnTo: Geocache | undefined;
  legMeters: LegMeters;
  settings: Pick<
    TrailSettings,
    'detourFactor' | 'walkingSpeedKmh' | 'minutesPerCache'
  >;
}): number {
  if (remaining.length === 0 || !returnTo) return 0;
  const estimated = estimatedLegMeters(settings.detourFactor);
  // The walker's own leg is never routed: no position is sent anywhere.
  let walkMeters = position
    ? distanceMeters(position, remaining[0]) * settings.detourFactor
    : 0;
  const route = [...remaining, returnTo];
  for (let index = 1; index < route.length; index++) {
    const [from, to] = [route[index - 1], route[index]];
    const meters = legMeters(from, to);
    // A skip or a turn can join two caches with no path between them, which no trail does.
    walkMeters += Number.isFinite(meters) ? meters : estimated(from, to);
  }
  return walkMinutes({ walkMeters, cacheCount: remaining.length }, settings);
}

export interface VisitEntry {
  code: string;
  outcome: 'found' | 'dnf';
  at: string;
}

/** The finds and DNFs of a walk in walking order, as the field-notes file wants them; skips are left out. */
export function visitEntries(walk: WalkState): VisitEntry[] {
  const entries: VisitEntry[] = [];
  for (const code of walk.codes) {
    const record = walk.outcomes[code];
    if (record && record.outcome !== 'skipped') {
      entries.push({ code, outcome: record.outcome, at: record.at });
    }
  }
  return entries;
}

/** Under this, finds per hour swing wildly: one quick find reads as hundreds an hour. */
const MIN_PACE_MINUTES = 10;

/** True once enough time has passed for finds per hour to mean something. */
export function paceKnown({
  elapsedMinutes,
}: {
  elapsedMinutes: number;
}): boolean {
  return elapsedMinutes >= MIN_PACE_MINUTES;
}

/** Past this, the walker may have moved on without a new fix. */
const STALE_FIX_MS = 60_000;

/** True once a position fix is old enough to say so; a clock tick taken just before the fix counts as fresh. */
export function isStaleFix({
  fixedAt,
  now,
}: {
  fixedAt: number;
  now: number;
}): boolean {
  return now - fixedAt >= STALE_FIX_MS;
}
