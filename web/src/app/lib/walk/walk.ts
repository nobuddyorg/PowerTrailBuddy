import type { Geocache } from '../geocache/types';
import type { Trail } from '../trails/types';

export type WalkOutcome = 'found' | 'dnf' | 'skipped';

interface RecordedOutcome {
  outcome: WalkOutcome;
  /** ISO date-time. */
  at: string;
}

export interface WalkState {
  trailId: string;
  /** Walking order; orientWalk and reverseWalk move the caches with an outcome to the front. */
  codes: string[];
  /** ISO date-time. */
  startedAt: string;
  outcomes: Record<string, RecordedOutcome>;
  /** Codes with an outcome, oldest record first; the last is what undo takes back. */
  history: string[];
  /** Where the first outcome was recorded, with the parking nearest to it; kept here, as an import can drop the cache. Absent before, and in an older build's walk. */
  start?: Geocache;
}

export interface WalkProgress {
  done: number;
  total: number;
  found: number;
  dnf: number;
}

export interface WalkPace {
  elapsedMinutes: number;
  /** Finds per hour so far; 0 before any time has passed. */
  cachesPerHour: number;
}

const MILLISECONDS_PER_MINUTE = 60_000;

function hasOutcome(state: WalkState, code: string): boolean {
  return Object.hasOwn(state.outcomes, code);
}

/** Keeps the done codes in front and rearranges only the open ones. */
function withOpenCodes(
  state: WalkState,
  rearrange: (open: string[]) => string[],
): WalkState {
  const done = state.codes.filter((code) => hasOutcome(state, code));
  const open = state.codes.filter((code) => !hasOutcome(state, code));
  return { ...state, codes: [...done, ...rearrange(open)] };
}

export function startWalk(trail: Trail, at: string): WalkState {
  return {
    trailId: trail.id,
    codes: trail.caches.map((cache) => cache.code),
    startedAt: at,
    outcomes: {},
    history: [],
  };
}

function startingAt(codes: string[], index: number): string[] {
  return [...codes.slice(index), ...codes.slice(0, index)];
}

/** Reversed when `code` is the last open cache, else rotated; unknown codes change nothing. */
export function orientWalk(state: WalkState, code: string): WalkState {
  return withOpenCodes(state, (open) => {
    const index = open.indexOf(code);
    if (index === -1) return open;
    if (index === open.length - 1) return [...open].reverse();
    return startingAt(open, index);
  });
}

/** Walks the open caches in the opposite direction. */
export function reverseWalk(state: WalkState): WalkState {
  return withOpenCodes(state, (open) => [...open].reverse());
}

/** Pure: returns a new state; a later outcome replaces an earlier one, and a code outside the walk is ignored. */
export function recordOutcome(
  state: WalkState,
  code: string,
  outcome: WalkOutcome,
  at: string,
): WalkState {
  if (!state.codes.includes(code)) return state;
  return {
    ...state,
    outcomes: { ...state.outcomes, [code]: { outcome, at } },
    history: [...state.history.filter((each) => each !== code), code],
  };
}

/** Remembers where a walk with nothing recorded yet begins; once it has begun, nothing moves its start. */
export function beginAt(
  state: WalkState,
  start: Geocache | undefined,
): WalkState {
  if (!start || state.start || state.history.length > 0) return state;
  return { ...state, start };
}

function reopened(state: WalkState, code: string): WalkState {
  if (!hasOutcome(state, code)) return state;
  const outcomes = Object.fromEntries(
    Object.entries(state.outcomes).filter(([each]) => each !== code),
  );
  const history = state.history.filter((each) => each !== code);
  return { ...state, outcomes, history };
}

/** Takes back the outcome of `code`; the cache becomes open again where it stands, and a walk that began with it has not begun. */
export function withoutOutcome(state: WalkState, code: string): WalkState {
  const next = reopened(state, code);
  // Unchanged, a walk whose skipped caches are open again keeps its start.
  if (next === state || next.history.length > 0 || next.start?.code !== code)
    return next;
  const unbegun = { ...next };
  delete unbegun.start;
  return unbegun;
}

/** The codes with this outcome, in walking order. */
export function codesWith(state: WalkState, outcome: WalkOutcome): string[] {
  return state.codes.filter(
    (code) =>
      hasOutcome(state, code) && state.outcomes[code].outcome === outcome,
  );
}

/** Whether the walk can turn to `code` next: open or skipped, and not next already. */
export function canHeadFor(state: WalkState, code: string): boolean {
  if (code === nextCode(state)) return false;
  return (
    codesWith(state, 'skipped').includes(code) ||
    (state.codes.includes(code) && !hasOutcome(state, code))
  );
}

/** Goes to `code` next, a skipped one again; the later open caches follow it and the earlier ones come last, never turned around. */
export function headFor(state: WalkState, code: string): WalkState {
  if (!canHeadFor(state, code)) return state;
  return withOpenCodes(withoutOutcome(state, code), (open) =>
    startingAt(open, open.indexOf(code)),
  );
}

/** Takes back heading for `code`: the order of the walk `before` and its skip again, and whatever was recorded since stays. */
export function takeBackHeading(
  state: WalkState,
  { before, code }: { before: WalkState; code: string },
): WalkState {
  const ordered = { ...state, codes: before.codes };
  if (hasOutcome(state, code) || !hasOutcome(before, code)) return ordered;
  const place = before.history.indexOf(code);
  return {
    ...ordered,
    // Taken back with the skip when that was all there was.
    start: before.start,
    outcomes: { ...state.outcomes, [code]: before.outcomes[code] },
    history: [
      ...state.history.slice(0, place),
      code,
      ...state.history.slice(place),
    ],
  };
}

/** Opens the skipped caches again, the last one first, as the way back passes them. */
export function reopenSkipped(state: WalkState): WalkState {
  const skipped = codesWith(state, 'skipped');
  if (skipped.length === 0) return state;
  return reverseWalk(
    skipped.reduce((walk, code) => reopened(walk, code), state),
  );
}

/** Without the open caches `present` lacks, as after a re-import dropped them; recorded ones stay, and one that comes back is walked again. */
export function withoutMissingCaches(
  state: WalkState,
  present: ReadonlySet<string>,
): WalkState {
  return {
    ...state,
    codes: state.codes.filter(
      (code) => hasOutcome(state, code) || present.has(code),
    ),
  };
}

/** The caches still imported of a walk's codes, in their order. */
export function cachesOf(
  codes: readonly string[],
  byCode: ReadonlyMap<string, Geocache>,
): Geocache[] {
  return codes
    .map((code) => byCode.get(code))
    .filter((cache) => cache !== undefined);
}

/** The first code without an outcome; undefined once the walk is done. */
export function nextCode(state: WalkState): string | undefined {
  return state.codes.find((code) => !hasOutcome(state, code));
}

export function walkProgress(state: WalkState): WalkProgress {
  return {
    done: state.codes.filter((code) => hasOutcome(state, code)).length,
    total: state.codes.length,
    found: codesWith(state, 'found').length,
    dnf: codesWith(state, 'dnf').length,
  };
}

/** Time since the start and finds per hour, at `now` (ISO date-time); a clock before the start counts as no time. */
export function walkPace(state: WalkState, now: string): WalkPace {
  const elapsedMilliseconds = Date.parse(now) - Date.parse(state.startedAt);
  // NaN, from an unreadable time, counts as no time.
  const elapsedMinutes = Math.max(
    0,
    elapsedMilliseconds / MILLISECONDS_PER_MINUTE || 0,
  );
  const found = codesWith(state, 'found').length;
  return {
    elapsedMinutes,
    cachesPerHour: elapsedMinutes > 0 ? (found * 60) / elapsedMinutes : 0,
  };
}

/** The time of the latest outcome (ISO date-time), which is when a finished walk ended; `fallback` with none recorded. */
export function lastRecordedAt(state: WalkState, fallback: string): string {
  const code = state.history.findLast((each) => hasOutcome(state, each));
  return code === undefined ? fallback : state.outcomes[code].at;
}
