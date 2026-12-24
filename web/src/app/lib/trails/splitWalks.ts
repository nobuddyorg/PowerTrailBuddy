import type { Coordinates } from '../geocache/types';

export interface WalkLimits<T> {
  /** Whether a walk of this many metres, way back included, and caches is short enough. */
  fits: (walkMeters: number, cacheCount: number) => boolean;
  /** Walking meters from one point to the next. */
  legMeters: (from: T, to: T) => number;
  /** Shorter walks are left out. */
  minCaches: number;
}

/** From each point, only the longest walk that fits and those up to this many caches shorter are compared. */
const CUTS_COMPARED = 25;

/** The best way to cut what is left of the path from one point on. */
interface Plan {
  /** Two for each cache walked less minCaches for each walk, so another walk must add over half a smallest trail. */
  score: number;
  /** Whole metres, way back included: plans that differ by rounding alone are equal. */
  meters: number;
  /** One past the first walk's last point; the point itself when it is left out. */
  end: number;
  /** One past the last point a walk from here still fits to. */
  reach: number;
}

/** Metres along the path to each next point, while a walk that far fits even without its way back. */
function metersAlong(
  legs: readonly number[],
  {
    start,
    lastEnd,
    fits,
  }: { start: number; lastEnd: number; fits: WalkLimits<unknown>['fits'] },
): number[] {
  const along = [0];
  for (let position = start + 1; position < lastEnd; position++) {
    const meters = along[along.length - 1] + legs[position - 1];
    if (!fits(meters, along.length + 1)) break;
    along.push(meters);
  }
  return along;
}

/** The best plan from start on, given the best from every later point. */
function planFrom<T>(
  ordered: readonly T[],
  {
    start,
    legs,
    plans,
    limits: { fits, legMeters, minCaches },
  }: {
    start: number;
    legs: readonly number[];
    plans: readonly Plan[];
    limits: WalkLimits<T>;
  },
): Plan {
  const next = plans[start + 1];
  // A walk from one point earlier rarely fits farther, so its longest is looked for near the last one.
  const lastEnd = Math.min(ordered.length, next.reach + CUTS_COMPARED);
  const along = metersAlong(legs, { start, lastEnd, fits });
  const walkMeters = (count: number) =>
    along[count - 1] + legMeters(ordered[start + count - 1], ordered[start]);
  const longest =
    along.findLastIndex((_, index) => fits(walkMeters(index + 1), index + 1)) +
    1;
  const reach = start + longest;
  let best: Plan = { ...next, end: start, reach };
  const shortest = Math.max(minCaches, longest - CUTS_COMPARED);
  // On a tie the later one wins: any walk over leaving the first point out, and the longest of them.
  for (let count = shortest; count <= longest; count++) {
    const end = start + count;
    const score = plans[end].score + 2 * count - minCaches;
    if (score < best.score) continue;
    const walk = walkMeters(count);
    const meters = plans[end].meters + Math.round(walk);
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
  const legs = ordered
    .slice(1)
    .map((point, index) => limits.legMeters(ordered[index], point));
  const plans: Plan[] = [];
  plans[ordered.length] = {
    score: 0,
    meters: 0,
    end: ordered.length,
    reach: ordered.length,
  };
  for (let start = ordered.length - 1; start >= 0; start--)
    plans[start] = planFrom(ordered, { start, legs, plans, limits });
  const walks: T[][] = [];
  for (let start = 0; start < ordered.length;) {
    const { end } = plans[start];
    if (end > start) walks.push(ordered.slice(start, end));
    start = Math.max(end, start + 1);
  }
  return walks;
}
