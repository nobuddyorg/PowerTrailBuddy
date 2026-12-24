import type { Geocache } from '../geocache/types';
import { compareCodes } from './compareCodes';
import { filterCandidates } from './filterCaches';
import { linkComponentsWhere } from './linkComponents';
import { orderPath } from './orderPath';
import { roundTrips, type LoopLegs } from './roundTrips';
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
): Required<LoopLegs> {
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

/** The linked groups, each in walking order, with how far each leg is. */
export function orderedGroups(
  caches: readonly Geocache[],
  {
    settings,
    locallyFound,
    walkingDistances = NO_WALKING_DISTANCES,
  }: TrailInput,
): { groups: Geocache[][]; legMeters: LegMeters } {
  const { legMeters, ordering } = legsOf(
    walkingDistances,
    settings.detourFactor,
  );
  const groups = linkComponentsWhere(
    filterCandidates(caches, { settings, locallyFound }),
    {
      maxGapMeters: settings.maxGapMeters,
      isLinked: isWalkableGap(legMeters, settings),
    },
  ).map((group) => orderPath(group, ordering));
  return { groups, legMeters };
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
    ordering,
  }: { settings: TrailSettings; maxWalkMinutes: number } & LoopLegs,
): Geocache[][] {
  const limits = {
    fits: (walkMeters: number, cacheCount: number) =>
      walkMeters <= settings.maxWalkKilometers * 1000 &&
      walkMinutes({ walkMeters, cacheCount }, settings) <= maxWalkMinutes,
    legMeters,
    minCaches: settings.minCaches,
  };
  const walksIn = (group: readonly Geocache[]) => {
    const walks = splitWalks(group, limits);
    if (walks.length > 0 || maxWalkMinutes === Infinity) return walks;
    return splitWalks(group, {
      ...limits,
      minCaches: fewestInShortTime(settings.minCaches),
    });
  };
  // A round trip is never longer than the walk it closes, so it still fits.
  const walks = groups
    .filter((group) => group.length >= settings.minCaches)
    .flatMap(walksIn);
  if (!settings.loopsOnly) return walks;
  return roundTrips(walks, {
    maxReturnMeters: settings.maxReturnMeters,
    legMeters,
    ordering,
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
  const { groups, legMeters } = orderedGroups(caches, input);
  const { ordering } = legsOf(walkingDistances, settings.detourFactor);
  return walksOf(groups, { settings, maxWalkMinutes, legMeters, ordering })
    .map((walk) => scoreTrail(walk, { settings, legMeters }))
    .sort(compareTrails);
}
