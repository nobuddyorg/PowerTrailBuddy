'use client';

import { useCallback, useEffect, useRef } from 'react';

import { connectOtherWindows, NO_OTHER_WINDOWS } from './data/otherWindows';
import { loadPreferences } from './data/store';
import type { DataCore } from './dataCore';

/** Turns walking routes off here as soon as another window did, though nobody looks at this one, and never on; returns what tells the others. `onFailure` must be stable. */
export function useRoutesOptOut(
  { current, update }: Pick<DataCore, 'current' | 'update'>,
  { ready, onFailure }: { ready: boolean; onFailure: () => void },
): () => void {
  const others = useRef(NO_OTHER_WINDOWS);
  const follow = useCallback(async () => {
    let shown: ReturnType<typeof current>;
    let stored: Awaited<ReturnType<typeof loadPreferences>>;
    do {
      shown = current();
      stored = await loadPreferences();
      // A choice made here meanwhile is missing from what was read, so it is read again.
    } while (current() !== shown);
    if (stored.walkingRoutes) return;
    // Also when they are off here: a refresh that has just read "on" sees a change and reads again.
    update({ preferences: { ...shown.preferences, walkingRoutes: false } });
  }, [current, update]);

  // Open while the data still loads, as all of it can be cleared by then.
  useEffect(() => {
    others.current = connectOtherWindows(() => void follow().catch(onFailure));
    return () => {
      others.current.close();
      others.current = NO_OTHER_WINDOWS;
    };
  }, [follow, onFailure]);

  // What was told while this window was loading may be missing from what it loaded.
  useEffect(() => {
    if (ready) follow().catch(onFailure);
  }, [follow, onFailure, ready]);

  return useCallback(() => others.current.tell(), []);
}
