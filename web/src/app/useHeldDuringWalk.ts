'use client';

import { useState } from 'react';

/** The value as it was when the walk `walkKey` names began, and as it is while that is ''. */
export function useHeldDuringWalk<Value>(value: Value, walkKey: string): Value {
  const [held, setHeld] = useState({ value, walkKey });
  const changed = walkKey === '' && held.value !== value;
  if (changed || held.walkKey !== walkKey) setHeld({ value, walkKey });
  return held.value;
}
