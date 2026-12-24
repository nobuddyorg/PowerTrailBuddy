import type { Coordinates } from '../geocache/types';
import {
  improvePath,
  improveTour,
  passingFirst,
  type TourSearch,
} from './improveTour';
import {
  nearestNeighbourOrder,
  nearestOthers,
  planeDistance,
} from './nearestNeighbour';
import { projectToPlane, type PlanePoint } from './projection';

/** Counted steps of improving one order; bounds the work for a huge component while staying deterministic. */
const DEFAULT_MAX_MOVE_EVALUATIONS = 20_000_000;

/** Counted distance evaluations of each nearest-neighbour search; the sweep needs far fewer unless a group runs north–south. */
const DEFAULT_MAX_NEIGHBOUR_EVALUATIONS = 20_000_000;

/** Each step by walking legs, and each move, looks at this many plane-nearest points: both ways along a line, and across it. */
const NEAR_COUNT = 8;

/** What a leg no path walks counts as: longer than any walk, yet finite, so that leaving one out is a saving like any other. */
const UNWALKABLE_METERS = 1e9;

export interface OrderOptions<T> {
  /** Walking meters between two points, the same either way round; plane distance when left out. */
  legMeters?: (from: T, to: T) => number;
  maxMoveEvaluations?: number;
  maxNeighbourEvaluations?: number;
}

type MetersBetween = TourSearch['metersBetween'];

function planeMeters(plane: readonly PlanePoint[]): MetersBetween {
  return (from, to) => planeDistance(plane[from], plane[to]);
}

/** Legs between positions, each measured once: legMeters costs far more than looking a leg up. */
function legsBetween<T>(
  points: readonly T[],
  legMeters: (from: T, to: T) => number,
): MetersBetween {
  // By the later position, then the earlier: a leg is the same either way round.
  const measured = points.map((): (number | undefined)[] => []);
  return (from, to) => {
    const legsBack = measured[Math.max(from, to)];
    const earlier = Math.min(from, to);
    const known = legsBack[earlier];
    if (known !== undefined) return known;
    const meters = Math.min(
      UNWALKABLE_METERS,
      legMeters(points[from], points[to]),
    );
    legsBack[earlier] = meters;
    return meters;
  };
}

function squaredNorm({ x, y }: PlanePoint): number {
  return x * x + y * y;
}

/** The point farthest from the center, the earliest on a tie: on a chain, one of its ends. */
function extremePoint(plane: readonly PlanePoint[]): number {
  return plane.reduce(
    (farthest, point, position) =>
      squaredNorm(point) > squaredNorm(plane[farthest]) ? position : farthest,
    0,
  );
}

/** Which of the nearest, given nearest first, has the shortest leg from `from`: the nearer in the plane on a tie. */
function shortestLeg(
  metersBetween: MetersBetween,
): (from: number, nearest: readonly number[]) => number {
  return (from, nearest) => {
    const legs = nearest.map((to) => metersBetween(from, to));
    return legs.indexOf(Math.min(...legs));
  };
}

function lengthOf(
  order: readonly number[],
  metersBetween: MetersBetween,
): number {
  let total = 0;
  for (let index = 1; index < order.length; index++) {
    total += metersBetween(order[index - 1], order[index]);
  }
  return total;
}

/** Walking order of an open path through all points: nearest neighbour from an extreme point, then made shorter; by legMeters where given. */
export function orderPath<T extends Coordinates>(
  points: readonly T[],
  {
    legMeters,
    maxMoveEvaluations = DEFAULT_MAX_MOVE_EVALUATIONS,
    maxNeighbourEvaluations = DEFAULT_MAX_NEIGHBOUR_EVALUATIONS,
  }: OrderOptions<T> = {},
): T[] {
  if (points.length === 0) return [];
  const plane = projectToPlane(points);
  const start = extremePoint(plane);
  const nearest = nearestOthers(plane, {
    count: NEAR_COUNT,
    maxEvaluations: maxNeighbourEvaluations,
  });
  const planeOrder = improvePath(
    nearestNeighbourOrder(plane, {
      start,
      count: 1,
      choose: () => 0,
      maxEvaluations: maxNeighbourEvaluations,
    }),
    {
      metersBetween: planeMeters(plane),
      nearest,
      maxSteps: maxMoveEvaluations,
    },
  );
  if (legMeters === undefined)
    return planeOrder.map((position) => points[position]);
  const metersBetween = legsBetween(points, legMeters);
  const legOrder = nearestNeighbourOrder(plane, {
    start,
    count: NEAR_COUNT,
    choose: shortestLeg(metersBetween),
    maxEvaluations: maxNeighbourEvaluations,
  });
  // Improving never lengthens an order, so the result is never a longer walk than the plane order.
  const shorter =
    lengthOf(legOrder, metersBetween) < lengthOf(planeOrder, metersBetween)
      ? legOrder
      : planeOrder;
  return improvePath(shorter, {
    metersBetween,
    nearest,
    maxSteps: maxMoveEvaluations,
  }).map((position) => points[position]);
}

/** The same points as a round trip back to the first, made shorter by legMeters from the given order and still walked its way round. */
export function shortenLoop<T extends Coordinates>(
  ordered: readonly T[],
  {
    legMeters,
    maxMoveEvaluations = DEFAULT_MAX_MOVE_EVALUATIONS,
    maxNeighbourEvaluations = DEFAULT_MAX_NEIGHBOUR_EVALUATIONS,
  }: OrderOptions<T> & Pick<Required<OrderOptions<T>>, 'legMeters'>,
): T[] {
  const plane = projectToPlane(ordered);
  const tour = improveTour(
    ordered.map((_, position) => position),
    {
      metersBetween: legsBetween(ordered, legMeters),
      nearest: nearestOthers(plane, {
        count: NEAR_COUNT,
        maxEvaluations: maxNeighbourEvaluations,
      }),
      maxSteps: maxMoveEvaluations,
    },
  );
  const start = tour.indexOf(0);
  const rest = passingFirst(
    [...tour.slice(start + 1), ...tour.slice(0, start)],
    { earlier: 1, later: ordered.length - 1 },
  );
  return [0, ...rest].map((position) => ordered[position]);
}
