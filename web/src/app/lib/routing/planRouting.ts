import type { Geocache } from '../geocache/types';
import {
  findTrails,
  linkedGroups,
  type TrailInput,
} from '../trails/findTrails';
import { distanceMeters } from '../trails/geo';
import { gridNeighbourhood } from '../trails/linkComponents';
import type { Trail } from '../trails/types';
import {
  NO_WALKING_DISTANCES,
  pairKey,
  type WalkingDistances,
} from '../trails/walkingDistances';
import { coverPairs, filledUp, type Pair } from './coverPairs';
import { MAX_REQUESTS } from './requestPolicy';

/** Every unrouted pair closer than maxGapMeters, through the grid: each one links on its estimate alone. */
function unroutedLinks(
  caches: readonly Geocache[],
  {
    maxGapMeters,
    distances,
  }: { maxGapMeters: number; distances: WalkingDistances },
): Pair[] {
  const near = gridNeighbourhood(caches, maxGapMeters);
  return caches.flatMap((cache, position) =>
    near(position)
      .filter(
        (other) =>
          other > position &&
          distanceMeters(cache, caches[other]) < maxGapMeters &&
          !distances.has(pairKey(cache, caches[other])),
      )
      .map((other): Pair => [cache, caches[other]]),
  );
}

/** Each leg of a trail, the way back first. */
function legsOf(caches: readonly Geocache[]): Pair[] {
  const previous = [caches[caches.length - 1], ...caches];
  return caches.map((cache, index) => [previous[index], cache]);
}

/** Every leg of every trail, way back included, that is still unrouted. */
function unroutedLegs(
  trails: readonly Trail[],
  distances: WalkingDistances,
): Pair[] {
  return trails
    .flatMap((trail) => legsOf(trail.caches))
    .filter(([from, to]) => !distances.has(pairKey(from, to)));
}

/** The requests still needed to route the links and legs of every group big enough for a trail, the best trails first, at most a visit's worth; none once all are known. */
export function routingBatches(
  caches: readonly Geocache[],
  input: TrailInput,
): (readonly Geocache[])[] {
  const distances = input.walkingDistances ?? NO_WALKING_DISTANCES;
  const trails = findTrails(caches, input);
  const bestFirst = [
    ...new Set([
      ...trails.flatMap((trail) => trail.caches),
      ...linkedGroups(caches, input).flat(),
    ]),
  ];
  const links = unroutedLinks(bestFirst, {
    maxGapMeters: input.settings.maxGapMeters,
    distances,
  });
  // Trail legs wait for the links: until they are routed, the trails they would join may still split.
  const pairs = links.length > 0 ? links : unroutedLegs(trails, distances);
  // Only the first is sent before the next plan, so only it is worth the search for its nearest caches.
  return coverPairs(pairs, MAX_REQUESTS).map((batch, position) =>
    position === 0 ? filledUp(batch, bestFirst) : batch,
  );
}
