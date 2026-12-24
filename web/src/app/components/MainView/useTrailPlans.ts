'use client';

import { useState } from 'react';

import type { PanelView } from './usePanel';

/** What the user has chosen for the walk of an open trail. */
export interface TrailPlan {
  /** The other way round. */
  reversed: boolean;
  /** Codes of the caches close by to fetch. */
  added: ReadonlySet<string>;
}

const UNPLANNED: TrailPlan = { reversed: false, added: new Set() };
const NO_PLANS: ReadonlyMap<string, TrailPlan> = new Map();

/** The plan of the trail in view, kept by the id it was opened under while caches or other trails are looked at, and forgotten at the list. */
export function useTrailPlans(view: PanelView) {
  const [plans, setPlans] = useState(NO_PLANS);
  if (view.kind === 'list' && plans !== NO_PLANS) setPlans(NO_PLANS);
  const trailId = view.kind === 'trail' ? view.trailId : '';
  return {
    plan: plans.get(trailId) ?? UNPLANNED,
    changePlan: (plan: TrailPlan) =>
      setPlans((current) => new Map(current).set(trailId, plan)),
  };
}
