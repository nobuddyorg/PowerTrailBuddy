import type { CacheType, Geocache } from '../geocache/types';
import { compareCodes } from './compareCodes';
import { exclusionReasons, type ExclusionReason } from './filterCaches';
import { distanceMeters } from './geo';
import { gridNeighbourhood } from './linkComponents';
import { walkMinutes } from './scoreTrail';
import type { Trail, TrailSettings } from './types';
import {
  isWalkableGap,
  legMetersFor,
  type WalkingDistances,
} from './walkingDistances';

/** Types found at their listed coordinates; a mystery's or multi's final is elsewhere, an event has a date. */
export const PICKUP_TYPES: readonly CacheType[] = [
  'traditional',
  'letterbox',
  'earthcache',
  'virtual',
  'webcam',
];

/** Only the trail settings keep a pickup off the trail, never its state or a mark. */
const SETTING_REASONS: readonly ExclusionReason[] = [
  'type',
  'difficulty',
  'terrain',
];

/** A cache on no trail, close enough to one to fetch on the way. */
export interface Pickup {
  cache: Geocache;
  /** The trail cache it is nearest to: the walk goes there and back from it. */
  nearCode: string;
  /** There and back from that cache: routed where known, else straight line times the detour factor. */
  detourMeters: number;
  /** The detour at walking speed plus the time at the cache. */
  detourMinutes: number;
}

export interface PickupInput {
  caches: readonly Geocache[];
  /** Codes of the caches on any trail, which are never pickups. */
  onTrails: ReadonlySet<string>;
  settings: TrailSettings;
  /** Caches marked found or ignored in the app. */
  locallyFound: ReadonlySet<string>;
  /** Routed pairs the trail search already asked for; pickups ask for none of their own. */
  walkingDistances: WalkingDistances;
}

function isPickupCandidate(
  cache: Geocache,
  { onTrails, settings, locallyFound }: PickupInput,
): boolean {
  return (
    PICKUP_TYPES.includes(cache.type) &&
    !onTrails.has(cache.code) &&
    exclusionReasons(cache, { settings, locallyFound }).every((reason) =>
      SETTING_REASONS.includes(reason),
    )
  );
}

function compareAlong(trail: Trail): (a: Pickup, b: Pickup) => number {
  const position = new Map(
    trail.caches.map((cache, index) => [cache.code, index]),
  );
  return (a, b) =>
    position.get(a.nearCode)! - position.get(b.nearCode)! ||
    a.detourMeters - b.detourMeters ||
    compareCodes(a.cache.code, b.cache.code);
}

/** Caches on no trail closer than maxGapMeters to one of `trail`'s, with no known barrier between, in the trail's order; found through the grid, never all pairs. */
export function pickupsFor(trail: Trail, input: PickupInput): Pickup[] {
  const { settings } = input;
  const legMeters = legMetersFor(input.walkingDistances, settings.detourFactor);
  const isWalkable = isWalkableGap(legMeters, settings);
  const candidates = input.caches.filter((cache) =>
    isPickupCandidate(cache, input),
  );
  const points = [...trail.caches, ...candidates];
  const neighbourhood = gridNeighbourhood(points, settings.maxGapMeters);
  const pickups: Pickup[] = [];
  candidates.forEach((cache, index) => {
    // In the trail's order, so the earlier of two as near wins.
    const reachable = neighbourhood(trail.caches.length + index)
      .filter((position) => position < trail.caches.length)
      .sort((a, b) => a - b)
      .map((position) => trail.caches[position])
      .filter(
        (member) =>
          distanceMeters(cache, member) < settings.maxGapMeters &&
          isWalkable(cache, member),
      );
    if (reachable.length === 0) return;
    const nearest = reachable.reduce((best, member) =>
      legMeters(cache, member) < legMeters(cache, best) ? member : best,
    );
    const detourMeters = 2 * legMeters(cache, nearest);
    pickups.push({
      cache,
      nearCode: nearest.code,
      detourMeters,
      detourMinutes: walkMinutes(
        { walkMeters: detourMeters, cacheCount: 1 },
        settings,
      ),
    });
  });
  return pickups.sort(compareAlong(trail));
}

/** The trail's caches with each pickup after its nearest one, or before it at the last, so the walk still ends on the trail. */
export function withPickups(
  caches: readonly Geocache[],
  pickups: readonly Pickup[],
): Geocache[] {
  const last = caches[caches.length - 1];
  return caches.flatMap((cache) => {
    const near = pickups
      .filter((pickup) => pickup.nearCode === cache.code)
      .map((pickup) => pickup.cache);
    return cache === last ? [...near, cache] : [cache, ...near];
  });
}
