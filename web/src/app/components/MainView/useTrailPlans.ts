'use client';

import { useState } from 'react';

/** What the user has chosen for the walk of an open trail. */
export interface TrailPlan {
  /** The other way round. */
  reversed: boolean;
  /** Codes of the caches close by to fetch. */
  added: ReadonlySet<string>;
}

const UNPLANNED: TrailPlan = { reversed: false, added: new Set() };
const NO_PLANS: ReadonlyMap<string, TrailPlan> = new Map();

/** The plan of the trail opened, by the id it was opened under: kept while caches or other trails are looked at, forgotten at the list, where the id is ''. */
export function useTrailPlans(trailId: string) {
  const [plans, setPlans] = useState(NO_PLANS);
  if (trailId === '' && plans !== NO_PLANS) setPlans(NO_PLANS);
  return {
    plan: plans.get(trailId) ?? UNPLANNED,
    changePlan: (plan: TrailPlan) =>
      setPlans((current) => new Map(current).set(trailId, plan)),
  };
}
