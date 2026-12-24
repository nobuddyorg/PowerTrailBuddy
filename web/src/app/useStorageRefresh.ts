'use client';

import { useEffect } from 'react';

import {
  loadIgnored,
  loadImportInfo,
  loadLocallyFound,
  loadPreferences,
  loadWalk,
} from './data/store';
import type { DataCore, StoredData } from './dataCore';
import { changedProgress } from './lib/ui-logic/changedProgress';

type LoadAll = () => Promise<StoredData>;

/** The caches are read only after an import, a query's removal or Clear all data elsewhere: thousands of them are too much for every glance at the phone. */
async function loadChanges(
  shown: StoredData,
  loadAll: LoadAll,
): Promise<Partial<StoredData>> {
  const importInfo = await loadImportInfo();
  if (
    importInfo?.at !== shown.importInfo?.at ||
    importInfo?.removedAt !== shown.importInfo?.removedAt
  )
    return loadAll();
  const [walk, locallyFound, ignored, { walkingRoutes }] = await Promise.all([
    loadWalk(),
    loadLocallyFound(),
    loadIgnored(),
    loadPreferences(),
  ]);
  const { preferences } = shown;
  return {
    ...changedProgress(shown, { walk, locallyFound, ignored }),
    // An opt-out counts in every window; the sort and the dots stay each window's own.
    ...(walkingRoutes !== preferences.walkingRoutes && {
      preferences: { ...preferences, walkingRoutes },
    }),
  };
}

/** Shows what another open window stored once this one is visible again, so no tap goes to an outdated walk; `loadAll` and `onFailure` must be stable. */
export function useStorageRefresh(
  { current, update, matchesStorage }: DataCore,
  { loadAll, onFailure }: { loadAll: LoadAll; onFailure: () => void },
): void {
  useEffect(() => {
    const refresh = async () => {
      let shown: StoredData;
      let changes: Partial<StoredData>;
      do {
        shown = current();
        changes = await loadChanges(shown, loadAll);
        // An action taken meanwhile is missing from what was read, so it is read again.
      } while (current() !== shown);
      // A write refused meanwhile leaves this window ahead of storage.
      if (matchesStorage()) update(changes);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible' || !matchesStorage()) return;
      refresh().catch(onFailure);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () =>
      document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [current, loadAll, matchesStorage, onFailure, update]);
}
