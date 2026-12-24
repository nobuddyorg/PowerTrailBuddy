import type { Geocache } from '../geocache/types';
import { compareCodes } from './compareCodes';
import { filterCandidates } from './filterCaches';
import { linkComponentsWhere } from './linkComponents';
import { orderPath, type OrderOptions } from './orderPath';
import { roundTrips } from './roundTrips';
import { scoreTrail, walkMinutes } from './scoreTrail';
import { splitWalks } from './splitWalks';
import type { Trail, TrailSettings } from './types';
import {
  estimatedLegMeters,
  isWalkableGap,
  legMetersFor,
  NO_WALKING_DISTANCES,
  type LegMeters,
  type WalkingDistances,
} from './walkingDistances';

export interface TrailInput {
  settings: TrailSettings;
  locallyFound: ReadonlySet<string>;
  /** Routed walking distances; any pair without one counts as straight line times the detour factor. */
  walkingDistances?: WalkingDistances;
  /** The time the user has: longer chains are split into walks no longer than this; no limit when left out. */
  maxWalkMinutes?: number;
}

/** Until any leg is routed, every leg is an estimate and the order is found in the plane, exactly as before walking routes. */
function legsOf(
  walkingDistances: WalkingDistances,
  detourFactor: number,
): { legMeters: LegMeters; ordering: OrderOptions<Geocache> } {
  if (walkingDistances.size === 0)
    return { legMeters: estimatedLegMeters(detourFactor), ordering: {} };
  const legMeters = legMetersFor(walkingDistances, detourFactor);
  return { legMeters, ordering: { legMeters } };
}

function compareTrails(a: Trail, b: Trail): number {
  if (a.cachesPerHour > b.cachesPerHour) return -1;
  if (a.cachesPerHour < b.cachesPerHour) return 1;
  return b.caches.length - a.caches.length || compareCodes(a.id, b.id);
}

/** The suitable caches, linked where the gap is walkable, in groups big enough for a trail. */
export function linkedGroups(
  caches: readonly Geocache[],
  {
    settings,
    locallyFound,
    walkingDistances = NO_WALKING_DISTANCES,
  }: TrailInput,
): Geocache[][] {
  const { legMeters } = legsOf(walkingDistances, settings.detourFactor);
  return linkComponentsWhere(
    filterCandidates(caches, { settings, locallyFound }),
    {
      maxGapMeters: settings.maxGapMeters,
      isLinked: isWalkableGap(legMeters, settings),
    },
  ).filter((group) => group.length >= settings.minCaches);
}

/** How few caches a piece of a trail may hold where the time allows no walk of minCaches: half as many, but never one alone. */
function fewestInShortTime(minCaches: number): number {
  return Math.max(2, Math.ceil(minCaches / 2));
}

function walksOf(
  groups: readonly Geocache[][],
  {
    settings,
    maxWalkMinutes,
    legMeters,
  }: {
    settings: TrailSettings;
    maxWalkMinutes: number;
    legMeters: LegMeters;
  },
): Geocache[][] {
  const cut = settings.loopsOnly ? roundTrips : splitWalks;
  const walksWithin = (
    group: readonly Geocache[],
    { minutes, minCaches }: { minutes: number; minCaches: number },
  ) =>
    cut(group, {
      fits: (walkMeters, cacheCount) =>
        walkMeters <= settings.maxWalkKilometers * 1000 &&
        walkMinutes({ walkMeters, cacheCount }, settings) <= minutes,
      legMeters,
      maxReturnMeters: settings.maxReturnMeters,
      minCaches,
    });
  return groups.flatMap((group) => {
    const { minCaches } = settings;
    const walks = walksWithin(group, { minutes: maxWalkMinutes, minCaches });
    if (walks.length > 0) return walks;
    // Smaller pieces only of a trail there is with more time: a time never offers what Any does not.
    if (walksWithin(group, { minutes: Infinity, minCaches }).length === 0)
      return [];
    return walksWithin(group, {
      minutes: maxWalkMinutes,
      minCaches: fewestInShortTime(minCaches),
    });
  });
}

/** Filter, link, order, split by length and time, close into round trips if asked, and score: deterministic for the same input. */
export function findTrails(
  caches: readonly Geocache[],
  input: TrailInput,
): Trail[] {
  const {
    settings,
    walkingDistances = NO_WALKING_DISTANCES,
    maxWalkMinutes = Infinity,
  } = input;
  const { legMeters, ordering } = legsOf(
    walkingDistances,
    settings.detourFactor,
  );
  const groups = linkedGroups(caches, input).map((group) =>
    orderPath(group, ordering),
  );
  return walksOf(groups, { settings, maxWalkMinutes, legMeters })
    .map((walk) => scoreTrail(walk, { settings, legMeters }))
    .sort(compareTrails);
}
