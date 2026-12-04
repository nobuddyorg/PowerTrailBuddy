'use client';

import { useCallback } from 'react';

import { saveWalk, updateLocallyFound } from './data/store';
import { withPickups, type Pickup } from './lib/trails/pickups';
import type { Trail } from './lib/trails/types';
import {
  orientWalk,
  recordOutcome,
  reverseWalk,
  startWalk,
  undoLast,
  type WalkOutcome,
  type WalkState,
} from './lib/walk/walk';
import type { DataCore } from './dataCore';

export interface WalkStart {
  /** Walk the trail backwards. */
  reversed?: boolean;
  /** Begin at this end of the trail, e.g. the one nearest to the user. */
  fromCode?: string;
  /** Caches off the trail to fetch on the way, each from the trail cache nearest to it. */
  pickups?: readonly Pickup[];
}

const now = () => new Date().toISOString();

/** The guided walk: start, record, undo, turn around, end; a find also marks the cache found for every trail. */
export function useWalkActions({ current, update, persist }: DataCore) {
  const setWalk = useCallback(
    (walk: WalkState | undefined) => {
      update({ walk });
      persist(saveWalk(walk));
    },
    [persist, update],
  );

  const setFound = useCallback(
    (code: string, found: boolean) => {
      const change = (codes: ReadonlySet<string>) => {
        const next = new Set(codes);
        if (found) next.add(code);
        else next.delete(code);
        return next;
      };
      update({ locallyFound: change(current().locallyFound) });
      persist(updateLocallyFound(change));
    },
    [current, persist, update],
  );

  const begin = useCallback(
    (
      trail: Trail,
      { reversed = false, fromCode, pickups = [] }: WalkStart = {},
    ) => {
      let walk = startWalk(
        { ...trail, caches: withPickups(trail.caches, pickups) },
        now(),
      );
      if (reversed) walk = reverseWalk(walk);
      if (fromCode) walk = orientWalk(walk, fromCode);
      setWalk(walk);
    },
    [setWalk],
  );

  const record = useCallback(
    (code: string, outcome: WalkOutcome) => {
      const walk = current().walk;
      if (!walk) return;
      setWalk(recordOutcome(walk, code, outcome, now()));
      if (outcome === 'found') setFound(code, true);
    },
    [current, setFound, setWalk],
  );

  const undo = useCallback(() => {
    const walk = current().walk;
    const code = walk?.history.at(-1);
    if (!walk || code === undefined) return;
    const undone = walk.outcomes[code].outcome;
    setWalk(undoLast(walk));
    if (undone === 'found') setFound(code, false);
  }, [current, setFound, setWalk]);

  const reverse = useCallback(() => {
    const walk = current().walk;
    if (walk) setWalk(reverseWalk(walk));
  }, [current, setWalk]);

  return {
    startWalk: begin,
    recordOutcome: record,
    undoOutcome: undo,
    reverseWalk: reverse,
    endWalk: useCallback(() => setWalk(undefined), [setWalk]),
  };
}
