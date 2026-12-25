'use client';

import { useCallback, useRef } from 'react';

import { saveWalk, updateLocallyFound, updateWalk } from './data/store';
import type { Geocache } from './lib/geocache/types';
import type { Trail } from './lib/trails/types';
import { startOf } from './lib/ui-logic/wayBack';
import {
  beginAt,
  cachesOf,
  headFor,
  orientWalk,
  recordOutcome,
  reopenSkipped,
  reverseWalk,
  startWalk,
  takeBackHeading,
  withoutOutcome,
  type WalkOutcome,
  type WalkState,
} from './lib/walk/walk';
import type { DataCore } from './dataCore';

export interface WalkStart {
  /** Walk the trail backwards. */
  reversed?: boolean;
  /** Begin at this cache of the trail, e.g. the one nearest to the user. */
  fromCode?: string;
  /** The trail's caches with the ones close by to fetch, in the trail's direction; its own alone when left out. */
  caches?: readonly Geocache[];
}

const now = () => new Date().toISOString();

/** The guided walk: start, record, undo, turn around, head for another cache, end; a find also marks the cache found for every trail. */
export function useWalkActions({ current, update, persist }: DataCore) {
  // Whether the last write of the walk was refused, so that only this window has the whole of it.
  const unsaved = useRef(false);
  const trackWrite = useCallback((write: Promise<unknown>) => {
    write.then(
      () => (unsaved.current = false),
      () => (unsaved.current = true),
    );
  }, []);

  const setWalk = useCallback(
    (walk: WalkState | undefined) => {
      update({ walk });
      const write = saveWalk(walk);
      trackWrite(write);
      persist(write);
    },
    [trackWrite, persist, update],
  );

  // The stored walk gets the same change rather than this window's copy, which another open window may have outdated.
  const changeWalk = useCallback(
    (change: (walk: WalkState) => WalkState) => {
      const shown = current().walk;
      if (!shown) return;
      const next = change(shown);
      const isShown = (walk: WalkState | undefined) =>
        walk?.startedAt === shown.startedAt;
      update({ walk: next });
      const write = updateWalk((stored) => {
        if (unsaved.current) return next;
        return stored && isShown(stored) ? change(stored) : stored;
      });
      trackWrite(write);
      persist(
        write.then((stored) => {
          // Another window ended this walk, or began the next one, which this one then shows too.
          if (!isShown(stored) && isShown(current().walk)) {
            update({ walk: stored });
          }
        }),
      );
    },
    [current, trackWrite, persist, update],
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
      { reversed = false, fromCode, caches = trail.caches }: WalkStart = {},
    ) => {
      const { locallyFound, ignored } = current();
      // The trail shown is a moment behind a mark just made.
      const open = caches.filter(
        ({ code }) => !locallyFound.has(code) && !ignored.has(code),
      );
      let walk = startWalk({ ...trail, caches: open }, now());
      if (reversed) walk = reverseWalk(walk);
      if (fromCode) {
        // A round trip goes on from any of its caches; the last one of an open trail is its other end.
        const closes = trail.returnMeters <= current().settings.maxGapMeters;
        walk = closes ? headFor(walk, fromCode) : orientWalk(walk, fromCode);
      }
      setWalk(walk);
    },
    [current, setWalk],
  );

  const record = useCallback(
    (code: string, outcome: WalkOutcome) => {
      const { walk: shown, caches } = current();
      if (!shown) return;
      const at = now();
      const byCode = new Map(caches.map((cache) => [cache.code, cache]));
      const start = startOf(cachesOf(shown.codes, byCode));
      changeWalk((walk) =>
        recordOutcome(beginAt(walk, start), code, outcome, at),
      );
      if (outcome === 'found') setFound(code, true);
    },
    [changeWalk, current, setFound],
  );

  const undo = useCallback(() => {
    const walk = current().walk;
    const code = walk?.history.at(-1);
    if (!walk || code === undefined) return;
    const undone = walk.outcomes[code].outcome;
    // This window's last one, not the stored last one, which another window may have recorded unseen.
    changeWalk((each) => withoutOutcome(each, code));
    if (undone === 'found') setFound(code, false);
  }, [changeWalk, current, setFound]);

  const reverse = useCallback(() => changeWalk(reverseWalk), [changeWalk]);

  const headForCache = useCallback(
    (code: string) => {
      const before = current().walk;
      if (!before) return () => {};
      changeWalk((walk) => headFor(walk, code));
      const after = current().walk;
      return () => {
        if (current().walk !== after) return;
        changeWalk((walk) => takeBackHeading(walk, { before, code }));
      };
    },
    [changeWalk, current],
  );

  const reopen = useCallback(() => changeWalk(reopenSkipped), [changeWalk]);

  return {
    startWalk: begin,
    recordOutcome: record,
    undoOutcome: undo,
    reverseWalk: reverse,
    /** Makes a cache the next one; what it returns takes that back, as long as the walk has not changed since. */
    headForCache,
    reopenSkipped: reopen,
    endWalk: useCallback(() => setWalk(undefined), [setWalk]),
  };
}
