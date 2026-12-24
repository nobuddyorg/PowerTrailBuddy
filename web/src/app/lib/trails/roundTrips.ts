import type { Geocache } from '../geocache/types';
import { shortenLoop } from './orderPath';
import { walkingMeters } from './scoreTrail';
import { splitWalks, type Run, type WalkLimits } from './splitWalks';
import type { LegMeters } from './walkingDistances';

export interface RoundTripLimits extends WalkLimits<Geocache> {
  /** Walking meters from the last cache back to the first. */
  maxReturnMeters: number;
}

/** What a leg no path walks counts as in a sum: too long for any walk, yet finite, so sums can be taken apart again. */
const UNWALKABLE_METERS = 1e9;

function metersBeyond(meters: number, maxReturnMeters: number): number {
  return Math.max(0, meters - maxReturnMeters);
}

/** What a leg costs a round trip: its meters, and those beyond maxReturnMeters once more, as they lead past no cache. */
function legCost(meters: number, maxReturnMeters: number): number {
  return meters + metersBeyond(meters, maxReturnMeters);
}

/** Out on every other cache of the walk and back on the rest: along a road, no longer than there and straight back. */
function outAndBack(walk: readonly Geocache[]): Geocache[] {
  const out = walk.filter((_, position) => position % 2 === 0);
  const back = walk.filter((_, position) => position % 2 === 1);
  return [...out, ...back.reverse()];
}

/** Meters of a run of the group walked outAndBack, from sums taken once for the whole group. */
function outAndBackMeters(
  group: readonly Geocache[],
  legMeters: LegMeters,
): (run: Run) => number {
  const legs = group
    .slice(1)
    .map((cache, position) => legMeters(group[position], cache));
  const pastOne = [0];
  group.slice(2).forEach((cache, position) => {
    const meters = legMeters(group[position], cache);
    pastOne.push(pastOne[position] + Math.min(meters, UNWALKABLE_METERS));
  });
  return ({ start, count }) => {
    if (count === 1) return 0;
    const turn = start + count - 2;
    return legs[start] + pastOne[turn] - pastOne[start] + legs[turn];
  };
}

/** The same round trip, started after its shortest leg, the earliest on a tie: that leg becomes the way back. */
function startAfterShortestLeg(
  loop: readonly Geocache[],
  legMeters: LegMeters,
): Geocache[] {
  let start = 0;
  let shortest = legMeters(loop[loop.length - 1], loop[0]);
  for (let position = 1; position < loop.length; position++) {
    const leg = legMeters(loop[position - 1], loop[position]);
    if (leg < shortest) {
      start = position;
      shortest = leg;
    }
  }
  return [...loop.slice(start), ...loop.slice(0, start)];
}

/** A walk reordered to end next to its start, legs beyond maxReturnMeters left out where that is worth it; non-empty input that fits closed as roundTrips cuts it. */
export function closeLoop(
  walk: readonly Geocache[],
  { legMeters, fits, maxReturnMeters }: Omit<RoundTripLimits, 'minCaches'>,
): Geocache[] {
  const wayBack = legMeters(walk[walk.length - 1], walk[0]);
  const straightBack =
    walkingMeters(walk, legMeters) + metersBeyond(wayBack, maxReturnMeters);
  const alternating = outAndBack(walk);
  const seed =
    walkingMeters(alternating, legMeters) < straightBack ? alternating : walk;
  const improved = shortenLoop(seed, {
    legMeters: (from, to) => legCost(legMeters(from, to), maxReturnMeters),
  });
  // Cheaper legs can add up to more meters, but the seed always fits.
  const loop = fits(walkingMeters(improved, legMeters), walk.length)
    ? improved
    : seed;
  return startAfterShortestLeg(loop, legMeters);
}

/** The group cut into round trips, each within the limits, keeping those whose way back is at most maxReturnMeters. */
export function roundTrips(
  group: readonly Geocache[],
  limits: RoundTripLimits,
): Geocache[][] {
  const { legMeters, maxReturnMeters } = limits;
  const alternatingMeters = outAndBackMeters(group, legMeters);
  return splitWalks(group, {
    ...limits,
    closedMeters: (run) =>
      Math.min(
        run.along +
          legCost(
            legMeters(group[run.start + run.count - 1], group[run.start]),
            maxReturnMeters,
          ),
        alternatingMeters(run),
      ),
  })
    .map((walk) => closeLoop(walk, limits))
    .filter(
      (loop) => legMeters(loop[loop.length - 1], loop[0]) <= maxReturnMeters,
    );
}
