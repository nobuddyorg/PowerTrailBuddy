import { describe, expect, it } from 'vitest';

import { maxWalkMinutes, TIME_BUDGETS } from './trailSort';

describe('maxWalkMinutes', () => {
  it('sets no limit for any time', () => {
    expect(maxWalkMinutes('any')).toBe(Infinity);
  });

  it('limits a walk to the minutes chosen', () => {
    expect(TIME_BUDGETS.filter((budget) => budget !== 'any')).toEqual([
      60, 90, 120, 180, 240,
    ]);
    expect(maxWalkMinutes(90)).toBe(90);
  });
});
