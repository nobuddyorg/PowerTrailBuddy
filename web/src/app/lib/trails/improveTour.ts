export interface TourSearch {
  /** Meters between two points of the order, finite and the same either way round. */
  metersBetween: (from: number, to: number) => number;
  /** By point, the others near it: a 2-opt move is measured only where it joins two such points. */
  nearest: readonly (readonly number[])[];
  /** Counted work, each move measured and each pair of points turned round, so it is bounded yet deterministic. */
  maxSteps: number;
}

/** A move must save more than this: less is rounding noise, and two moves could undo each other forever. */
const NOISE_METERS = 0.001;

/** Swaps of two neighbouring stretches tried from each point; twice as many shorten a tour by about 0.1 % more. */
const SWAPS_PER_POINT = 2;

/** The most points in a stretch a swap moves. */
const LONGEST_STRETCH = 15;

// Multiples of these irrationals spread evenly over 0 to 1, so the stretches vary in length without any randomness.
const FIRST_STRIDE = 0.569840291;
const SECOND_STRIDE = 0.7548776662;

/** The first and last place of a run of points, going round past the tour's end. */
type Stretch = readonly [first: number, last: number];

interface Search extends TourSearch {
  points: Int32Array;
  placeOf: Int32Array;
  steps: number;
  /** During a swap, every stretch turned round since it began, so that it can be taken back. */
  turned?: Stretch[];
}

/** Turns a stretch round, or all the rest where that is shorter: the same round trip either way. */
function turnRound(search: Search, [first, last]: Stretch): void {
  const { points, placeOf } = search;
  const size = points.length;
  const length = ((last - first + size) % size) + 1;
  const isShorter = length * 2 <= size;
  let from = isShorter ? first : (last + 1) % size;
  let to = isShorter ? last : (first - 1 + size) % size;
  const pairs = Math.floor((isShorter ? length : size - length) / 2);
  for (let pair = 0; pair < pairs; pair++) {
    const point = points[from];
    points[from] = points[to];
    points[to] = point;
    placeOf[points[from]] = from;
    placeOf[point] = to;
    from = (from + 1) % size;
    to = (to - 1 + size) % size;
  }
  search.steps += pairs;
}

function turnAndRemember(search: Search, stretch: Stretch): void {
  turnRound(search, stretch);
  search.turned?.push(stretch);
}

function takeBack(search: Search, turned: readonly Stretch[]): void {
  [...turned].reverse().forEach((stretch) => {
    turnRound(search, stretch);
  });
}

interface Move {
  saved: number;
  stretch: Stretch;
  /** The points whose edges change: the next move starts at one of them. */
  ends: readonly number[];
}

/** The first 2-opt move that joins point to one of its nearest, in the place of its edge going `onward` places on, and saves meters. */
function moveFrom(
  search: Search,
  { point, onward }: { point: number; onward: number },
): Move | undefined {
  const { points, placeOf, metersBetween } = search;
  const size = points.length;
  const next = points[(placeOf[point] + onward) % size];
  const edge = metersBetween(point, next);
  for (const near of search.nearest[point]) {
    search.steps++;
    const joined = metersBetween(point, near);
    // Nearest first, and a move joining no closer than its edge saves nothing at this end: if it saves at the other, it is found there.
    if (joined >= edge) return undefined;
    const nearNext = points[(placeOf[near] + onward) % size];
    const removed = edge + metersBetween(near, nearNext);
    const saved = removed - joined - metersBetween(next, nearNext);
    if (saved > NOISE_METERS)
      return {
        saved,
        stretch:
          onward === 1
            ? [placeOf[next], placeOf[near]]
            : [placeOf[point], placeOf[nearNext]],
        ends: [point, next, near, nearNext],
      };
  }
  return undefined;
}

/** 2-opt from these points on, until no move from them or from any point it touched saves meters; the meters saved. */
function settle(search: Search, from: readonly number[]): number {
  const pending = [...from];
  let saved = 0;
  while (pending.length > 0 && search.steps < search.maxSteps) {
    const point = pending[pending.length - 1];
    const move =
      moveFrom(search, { point, onward: 1 }) ??
      moveFrom(search, { point, onward: search.points.length - 1 });
    if (move === undefined) {
      pending.pop();
    } else {
      turnAndRemember(search, move.stretch);
      saved += move.saved;
      pending.push(...move.ends);
    }
  }
  return saved;
}

/** The two neighbouring stretches of the swap-th try, from every place in turn; none longer than a quarter of the tour, so the rest is at least as long. */
function stretchesOf(
  swap: number,
  size: number,
): { start: number; first: number; second: number } {
  const longest = Math.min(LONGEST_STRETCH, Math.floor(size / 4));
  return {
    start: swap % size,
    first: 1 + Math.floor(((swap * FIRST_STRIDE) % 1) * longest),
    second: 1 + Math.floor(((swap * SECOND_STRIDE) % 1) * longest),
  };
}

/** Exchanges two neighbouring stretches, which no single 2-opt move can do, and settles around them; taken back unless that saves meters. */
function trySwap(search: Search, swap: number): void {
  const { points, metersBetween } = search;
  const size = points.length;
  const { start, first, second } = stretchesOf(swap, size);
  const placeAfter = (count: number) => (start + count) % size;
  const [before, a, b, c, d, after] = [
    0,
    1,
    first,
    first + 1,
    first + second,
    first + second + 1,
  ].map((count) => points[placeAfter(count)]);
  const removed =
    metersBetween(before, a) + metersBetween(b, c) + metersBetween(d, after);
  const added =
    metersBetween(before, c) + metersBetween(d, a) + metersBetween(b, after);
  const turned: Stretch[] = [];
  search.turned = turned;
  // Both turned round together, then each on its own: the two change places.
  turnAndRemember(search, [placeAfter(1), placeAfter(first + second)]);
  turnAndRemember(search, [placeAfter(1), placeAfter(second)]);
  turnAndRemember(search, [placeAfter(second + 1), placeAfter(first + second)]);
  const saved = settle(search, [before, a, b, c, d, after]) + removed - added;
  if (saved <= NOISE_METERS) takeBack(search, turned);
}

/** The order as a round trip, made shorter, never longer: 2-opt, then swaps of neighbouring stretches, which cuts detours 2-opt cannot. */
export function improveTour(
  order: readonly number[],
  { metersBetween, nearest, maxSteps }: TourSearch,
): number[] {
  const placeOf = new Int32Array(order.length);
  order.forEach((point, place) => {
    placeOf[point] = place;
  });
  const search: Search = {
    metersBetween,
    nearest: nearest.map((others, point) =>
      [...others].sort(
        (a, b) => metersBetween(point, a) - metersBetween(point, b),
      ),
    ),
    maxSteps,
    points: Int32Array.from(order),
    placeOf,
    steps: 0,
  };
  settle(search, order);
  const swaps = SWAPS_PER_POINT * order.length;
  for (let swap = 0; swap < swaps && search.steps < maxSteps; swap++)
    trySwap(search, swap);
  return [...search.points];
}

/** The order, or its reverse, that passes one point no later than another. */
export function passingFirst(
  order: readonly number[],
  { earlier, later }: { earlier: number; later: number },
): readonly number[] {
  return order.indexOf(earlier) <= order.indexOf(later)
    ? order
    : [...order].reverse();
}

/** The order as an open path, made shorter, never longer: a round trip through one more point no meters from any other, cut open there; still walked the way given. */
export function improvePath(
  order: readonly number[],
  { metersBetween, nearest, maxSteps }: TourSearch,
): readonly number[] {
  const gap = order.length;
  const tour = improveTour([...order, gap], {
    metersBetween: (from, to) =>
      from === gap || to === gap ? 0 : metersBetween(from, to),
    nearest: [...nearest.map((others) => [gap, ...others]), []],
    maxSteps,
  });
  const cut = tour.indexOf(gap);
  return passingFirst([...tour.slice(cut + 1), ...tour.slice(0, cut)], {
    earlier: order[0],
    later: order[order.length - 1],
  });
}
