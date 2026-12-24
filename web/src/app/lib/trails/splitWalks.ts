import type { Coordinates } from '../geocache/types';

/** Points next to each other on the path, walked as one. */
export interface Run {
  /** The first one's position on the path. */
  start: number;
  count: number;
  /** Meters along the path, without the way back. */
  along: number;
}

export interface WalkLimits<T> {
  /** Whether a walk of this many meters, way back included, and caches is short enough. */
  fits: (walkMeters: number, cacheCount: number) => boolean;
  /** Walking meters from one point to the next. */
  legMeters: (from: T, to: T) => number;
  /** Shorter walks are left out. */
  minCaches: number;
  /** Meters of a run with its way back; the leg from its last point to its first when left out. */
  closedMeters?: (run: Run) => number;
}

/** From each point, only the longest walk that fits and those up to this many caches shorter are compared. */
const CUTS_COMPARED = 25;

/** The best way to cut what is left of the path from one point on. */
interface Plan {
  /** Two for each cache walked less minCaches for each walk, so another walk must add over half a smallest trail. */
  score: number;
  /** Whole meters, way back included: plans that differ by rounding alone are equal. */
  meters: number;
  /** One past the first walk's last point; the point itself when it is left out. */
  end: number;
  /** One past the last point a walk from here still fits to. */
  reach: number;
}

/** Meters along the path from start to itself and each point before lastEnd. */
function metersAlong(
  legs: readonly number[],
  { start, lastEnd }: { start: number; lastEnd: number },
): number[] {
  const along = [0];
  for (let position = start + 1; position < lastEnd; position++)
    along.push(along[along.length - 1] + legs[position - 1]);
  return along;
}

/** The best plan from start on, given the best from every later point. */
function planFrom<T>(
  ordered: readonly T[],
  {
    start,
    legs,
    planAt,
    limits: {
      fits,
      legMeters,
      minCaches,
      closedMeters = ({ start, count, along }) =>
        along + legMeters(ordered[start + count - 1], ordered[start]),
    },
  }: {
    start: number;
    legs: readonly number[];
    planAt: (position: number) => Plan;
    limits: WalkLimits<T>;
  },
): Plan {
  const next = planAt(start + 1);
  // A walk from one point earlier rarely fits farther, so its longest is looked for near the last one.
  const lastEnd = Math.min(ordered.length, next.reach + CUTS_COMPARED);
  const along = metersAlong(legs, { start, lastEnd });
  const walkMeters = (count: number) =>
    closedMeters({ start, count, along: along[count - 1] });
  const longest =
    along.findLastIndex((_, index) => fits(walkMeters(index + 1), index + 1)) +
    1;
  const reach = start + longest;
  let best: Plan = { ...next, end: start, reach };
  const shortest = Math.max(minCaches, longest - CUTS_COMPARED);
  // On a tie the later one wins: any walk over leaving the first point out, and the longest of them.
  for (let count = shortest; count <= longest; count++) {
    const end = start + count;
    const rest = planAt(end);
    const score = rest.score + 2 * count - minCaches;
    if (score < best.score) continue;
    const walk = walkMeters(count);
    const meters = rest.meters + Math.round(walk);
    if (score === best.score && meters > best.meters) continue;
    if (fits(walk, count)) best = { score, meters, end, reach };
  }
  return best;
}

/** Consecutive walks that fit, way back included: most caches in few walks, then the least walking; what is left over is left out. */
export function splitWalks<T extends Coordinates>(
  ordered: readonly T[],
  limits: WalkLimits<T>,
): T[][] {
  const pathEnd = ordered.length;
  const legs = ordered
    .slice(1)
    .map((point, index) => limits.legMeters(ordered[index], point));
  // Worked out from the last point back, so the plan of a point sits as far from the start as the point from the end.
  const plans: Plan[] = [{ score: 0, meters: 0, end: pathEnd, reach: pathEnd }];
  const planAt = (position: number) => plans[pathEnd - position];
  for (let start = pathEnd - 1; start >= 0; start--)
    plans.push(planFrom(ordered, { start, legs, planAt, limits }));
  const walks: T[][] = [];
  for (let start = 0; start !== pathEnd;) {
    const { end } = planAt(start);
    if (end > start) walks.push(ordered.slice(start, end));
    start = Math.max(end, start + 1);
  }
  return walks;
}
