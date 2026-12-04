export type TrailSort = 'rate' | 'caches' | 'nearest' | 'shortest';
export type TrailFilter = 'short' | 'near';
/** The time the user has for a walk, in minutes. */
export type TimeBudget = 'any' | 60 | 90 | 120 | 180 | 240;

export const TRAIL_SORTS: readonly TrailSort[] = [
  'rate',
  'caches',
  'nearest',
  'shortest',
];
export const TRAIL_FILTERS: readonly TrailFilter[] = ['short', 'near'];
export const TIME_BUDGETS: readonly TimeBudget[] = [
  'any',
  60,
  90,
  120,
  180,
  240,
];

/** The longest a walk may take for findTrails: no limit for 'any'. */
export function maxWalkMinutes(budget: TimeBudget): number {
  return budget === 'any' ? Infinity : budget;
}
