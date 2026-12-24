import type { CacheType, Geocache } from '../geocache/types';
import { compareCodes } from './compareCodes';
import { exclusionReasons, type ExclusionReason } from './filterCaches';
import { distanceMeters } from './geo';
import { gridNeighbourhood } from './linkComponents';
import { walkingMeters, walkMinutes } from './scoreTrail';
import type { Trail, TrailSettings } from './types';
import {
  isWalkableGap,
  legMetersFor,
  type LegMeters,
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

/** Beside evenly spaced trail caches both slots cost the same but for rounding. */
const SAME_DETOUR_METERS = 1;

/** What fetching caches off the trail adds to its walk. */
export interface Detour {
  /** By legs routed where known, else straight line times the detour factor. */
  detourMeters: number;
  /** The detour at walking speed plus the time at the caches. */
  detourMinutes: number;
}

/** A cache on no trail, close enough to one to fetch on the way; its detour is what it adds alone. */
export interface Pickup extends Detour {
  cache: Geocache;
  /** The trail cache it is nearest to: the walk fetches it in the gap before or after that one. */
  nearCode: string;
}

/** A trail's walk with the chosen pickups in it, and what they add together. */
interface WalkWithPickups extends Detour {
  /** In walking order. */
  caches: readonly Geocache[];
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

function detourOf(
  { meters, cacheCount }: { meters: number; cacheCount: number },
  settings: TrailSettings,
): Detour {
  // Routed and estimated legs do not always add up, but a detour never shortens the walk.
  const detourMeters = Math.max(0, meters);
  return {
    detourMeters,
    detourMinutes: walkMinutes(
      { walkMeters: detourMeters, cacheCount },
      settings,
    ),
  };
}

interface Slot {
  /** The gap of the trail it is in: 0 after the first cache. */
  gap: number;
  /** The place among the caches already fetched in that gap. */
  position: number;
  /** What the walk grows by. */
  addedMeters: number;
}

/** Where fetching a pickup adds least, in the gap after or before its nearest trail cache, after it unless that is longer; so the trail keeps its order and both its ends. */
function slotFor(
  { cache, nearCode }: Pick<Pickup, 'cache' | 'nearCode'>,
  {
    caches,
    fetched,
    legMeters,
  }: {
    caches: readonly Geocache[];
    /** The caches already fetched in each gap of the trail. */
    fetched: readonly (readonly Geocache[])[];
    legMeters: LegMeters;
  },
): Slot {
  const slotsIn = (gap: number): Slot[] => {
    const stops = [...fetched[gap], caches[gap + 1]];
    return stops.map((to, position) => {
      const from = [caches[gap], ...stops][position];
      return {
        gap,
        position,
        addedMeters:
          legMeters(from, cache) + legMeters(cache, to) - legMeters(from, to),
      };
    });
  };
  const near = caches.findIndex((member) => member.code === nearCode);
  const slots = [near, near - 1]
    .filter((gap) => gap in fetched)
    .flatMap(slotsIn);
  return slots.reduce(
    (best, slot) =>
      best.addedMeters - slot.addedMeters > SAME_DETOUR_METERS ? slot : best,
    slots[0],
  );
}

const nothingFetched = ({ caches }: Trail): Geocache[][] =>
  caches.slice(1).map(() => []);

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
  const fetched = nothingFetched(trail);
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
    const { code: nearCode } = reachable.reduce(
      (best, member) =>
        legMeters(cache, member) < legMeters(cache, best) ? member : best,
      reachable[0],
    );
    const { addedMeters } = slotFor(
      { cache, nearCode },
      { caches: trail.caches, fetched, legMeters },
    );
    // No path on to the trail's next cache: the barrier is known there, only not yet from the nearest one.
    if (!Number.isFinite(addedMeters)) return;
    pickups.push({
      cache,
      nearCode,
      ...detourOf({ meters: addedMeters, cacheCount: 1 }, settings),
    });
  });
  return pickups.sort(compareAlong(trail));
}

/** The trail's walk with every pickup fetched, placed one after the other; together they often add less than their single detours. */
export function withPickups(
  trail: Trail,
  {
    pickups,
    settings,
    walkingDistances,
  }: { pickups: readonly Pickup[] } & Pick<
    PickupInput,
    'settings' | 'walkingDistances'
  >,
): WalkWithPickups {
  const legMeters = legMetersFor(walkingDistances, settings.detourFactor);
  const fetched = nothingFetched(trail);
  for (const pickup of pickups) {
    const { gap, position } = slotFor(pickup, {
      caches: trail.caches,
      fetched,
      legMeters,
    });
    fetched[gap].splice(position, 0, pickup.cache);
  }
  const caches = trail.caches.flatMap((cache, index) => [
    cache,
    ...(fetched[index] ?? []),
  ]);
  const meters =
    walkingMeters(caches, legMeters) - walkingMeters(trail.caches, legMeters);
  return {
    caches,
    ...detourOf({ meters, cacheCount: pickups.length }, settings),
  };
}
