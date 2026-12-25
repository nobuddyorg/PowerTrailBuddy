'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { requestPersistentStorage } from './data/browserStorage';
import { takeSharedFiles } from './data/sharedFiles';
import {
  clearAllData,
  DEFAULT_PREFERENCES,
  loadCaches,
  loadIgnored,
  loadImportInfo,
  loadLocallyFound,
  loadPreferences,
  loadSettings,
  loadWalk,
  markQueryRemoved,
  mergeIntoStoredCaches,
  saveImportInfo,
  saveSettings,
  updatePreferences,
  type ImportInfo,
  type UiPreferences,
} from './data/store';
import type { DataCore, StoredData } from './dataCore';
import { withBasePath } from './env';
import { importFiles, type ImportedFile } from './lib/geocache/importFiles';
import {
  mergeCaches,
  type IncomingCaches,
  type MergedCaches,
} from './lib/geocache/mergeCaches';
import { SAMPLE_SOURCES } from './lib/geocache/sample';
import {
  isSharedLaunch,
  withoutSharedParam,
} from './lib/navigation/sharedLaunch';
import { DEFAULT_TRAIL_SETTINGS, type TrailSettings } from './lib/trails/types';
import { useMarkActions } from './useMarkActions';
import { useRoutesOptOut } from './useRoutesOptOut';
import { useStorageRefresh } from './useStorageRefresh';
import { useWalkActions } from './useWalkActions';

export type AppError =
  | 'load-failed'
  | 'import-failed'
  | 'save-failed'
  | 'sample-failed'
  | 'share-empty';

export interface ImportSummary {
  /** Caches read from this import, before merging with what was there. */
  cacheCount: number;
  files: ImportedFile[];
  /** Stored caches gone because the queries that had them were imported again without them. */
  removedCount: number;
}

const EMPTY_DATA: StoredData = {
  caches: [],
  settings: DEFAULT_TRAIL_SETTINGS,
  locallyFound: new Set(),
  ignored: new Set(),
  walk: undefined,
  preferences: DEFAULT_PREFERENCES,
  importInfo: undefined,
};

// Served from public/sample/: invented caches, the same two files a Pocket Query download holds.
const SAMPLE_FILES = SAMPLE_SOURCES.map((source) => `${source}.gpx`);

async function loadStoredData(): Promise<StoredData> {
  const [
    caches,
    settings,
    locallyFound,
    ignored,
    walk,
    preferences,
    importInfo,
  ] = await Promise.all([
    loadCaches(),
    loadSettings(),
    loadLocallyFound(),
    loadIgnored(),
    loadWalk(),
    loadPreferences(),
    loadImportInfo(),
  ]);
  return {
    caches,
    settings,
    locallyFound,
    ignored,
    walk,
    preferences,
    importInfo,
  };
}

async function fetchSampleFiles(): Promise<File[]> {
  return Promise.all(
    SAMPLE_FILES.map(async (name) => {
      const response = await fetch(withBasePath(`/sample/${name}`));
      if (!response.ok) throw new Error(`Sample ${name}: ${response.status}`);
      return new File([await response.blob()], name, {
        type: 'application/gpx+xml',
      });
    }),
  );
}

/** Everything the app keeps, loaded from and written back to browser storage, with the actions that change it. */
export function useAppState() {
  const [ready, setReady] = useState(false);
  const [data, setData] = useState<StoredData>(EMPTY_DATA);
  const [importing, setImporting] = useState(false);
  const [lastImport, setLastImport] = useState<ImportSummary>();
  const [error, setError] = useState<AppError>();
  // Taken from the worker's cache already; imported only once the user agrees.
  const [pendingShare, setPendingShare] = useState<readonly File[]>([]);
  // The latest data for actions that derive the next value and also store it, outside a state updater.
  const dataRef = useRef(data);
  const matchesStorageRef = useRef(false);
  // Whether an import was refused, so that only this window has its caches.
  const importUnsavedRef = useRef(false);

  const update = useCallback((next: Partial<StoredData>) => {
    dataRef.current = { ...dataRef.current, ...next };
    setData(dataRef.current);
  }, []);

  const reportUnsaved = useCallback(() => {
    matchesStorageRef.current = false;
    setError('save-failed');
  }, []);

  const persist = useCallback(
    (write: Promise<void>) => {
      write.catch(reportUnsaved);
    },
    [reportUnsaved],
  );

  const core: DataCore = {
    current: useCallback(() => dataRef.current, []),
    update,
    persist,
    matchesStorage: useCallback(() => matchesStorageRef.current, []),
  };

  const reportUnread = useCallback(() => setError('load-failed'), []);
  useStorageRefresh(core, { loadAll: loadStoredData, onFailure: reportUnread });
  const tellRoutesOff = useRoutesOptOut(core, {
    ready,
    onFailure: reportUnread,
  });

  // Merged into what is stored, not this window's copy, which another open window may have outdated.
  const mergeStored = useCallback(
    async (incoming: IncomingCaches): Promise<MergedCaches> => {
      const merged = await mergeIntoStoredCaches(incoming);
      return importUnsavedRef.current
        ? mergeCaches(dataRef.current.caches, incoming)
        : merged;
    },
    [],
  );

  /** Whether caches were read and stored, and not only shown. */
  const importSelected = useCallback(
    async (files: readonly File[]): Promise<boolean> => {
      if (files.length === 0) return false;
      let stored = true;
      setImporting(true);
      // Gone for good: an import that fails must not end under the summary of the one before.
      setLastImport(undefined);
      try {
        const result = await importFiles(files);
        const { caches, removedCount } = await mergeStored(result).catch(() => {
          stored = false;
          importUnsavedRef.current = true;
          reportUnsaved();
          return mergeCaches(dataRef.current.caches, result);
        });
        update({ caches });
        setLastImport({
          cacheCount: result.caches.length,
          files: result.files,
          removedCount,
        });
        const readFiles = result.files.filter((file) => !file.error);
        if (readFiles.length === 0) return false;
        const importInfo: ImportInfo = {
          at: new Date().toISOString(),
          cacheCount: result.caches.length,
          fileNames: readFiles.map((file) => file.name),
        };
        update({ importInfo });
        // A record of caches the browser refused would name an import that a reload does not have.
        if (stored) persist(saveImportInfo(importInfo));
        return stored && result.caches.length > 0;
      } catch {
        setError('import-failed');
        return false;
      } finally {
        setImporting(false);
      }
    },
    [mergeStored, persist, reportUnsaved, update],
  );

  const importOwnFiles = useCallback(
    async (files: readonly File[]) => {
      // Not awaited: Firefox asks the user, who may never answer. Not for the sample, which is no data of theirs.
      if (await importSelected(files)) void requestPersistentStorage();
    },
    [importSelected],
  );

  const importSample = useCallback(async () => {
    let files: File[];
    try {
      files = await fetchSampleFiles();
    } catch {
      setError('sample-failed');
      return;
    }
    await importSelected(files);
  }, [importSelected]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const stored = await loadStoredData();
        if (!cancelled) {
          update(stored);
          matchesStorageRef.current = true;
        }
      } catch {
        if (!cancelled) setError('load-failed');
      }
      if (cancelled) return;
      setReady(true);
      if (!isSharedLaunch(window.location.search)) return;
      window.history.replaceState(
        window.history.state,
        '',
        withoutSharedParam(window.location.href),
      );
      try {
        const shared = await takeSharedFiles();
        // The worker stores nothing for a share it refused, yet still redirects here.
        if (shared.length === 0) setError('share-empty');
        else setPendingShare(shared);
      } catch {
        setError('import-failed');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [update]);

  const acceptShare = useCallback(async () => {
    const files = pendingShare;
    setPendingShare([]);
    await importOwnFiles(files);
  }, [importOwnFiles, pendingShare]);

  const applySettings = useCallback(
    (settings: TrailSettings) => {
      update({ settings });
      persist(saveSettings(settings));
    },
    [persist, update],
  );

  const setPreferences = useCallback(
    (change: Partial<UiPreferences>) => {
      const preferences = { ...dataRef.current.preferences, ...change };
      update({ preferences });
      const write = updatePreferences(change);
      persist(
        change.walkingRoutes === false ? write.then(tellRoutesOff) : write,
      );
    },
    [persist, tellRoutesOff, update],
  );

  const removeQuery = useCallback(
    async (source: string) => {
      try {
        const { caches } = await mergeStored({
          caches: [],
          sources: [source],
        });
        const { importInfo } = dataRef.current;
        const removedAt = new Date().toISOString();
        update({
          caches,
          importInfo: importInfo && { ...importInfo, removedAt },
        });
        persist(markQueryRemoved(removedAt));
      } catch {
        setError('save-failed');
      }
    },
    [mergeStored, persist, update],
  );

  const clearData = useCallback(async () => {
    try {
      await clearAllData();
      tellRoutesOff();
      importUnsavedRef.current = false;
      update(EMPTY_DATA);
      setLastImport(undefined);
    } catch {
      setError('save-failed');
    }
  }, [tellRoutesOff, update]);

  return {
    ready,
    ...data,
    importing,
    lastImport,
    error,
    pendingShare,
    acceptShare,
    declineShare: useCallback(() => setPendingShare([]), []),
    importFiles: importOwnFiles,
    importSample,
    applySettings,
    setPreferences,
    removeQuery,
    clearData,
    ...useMarkActions(core),
    ...useWalkActions(core),
    dismissImport: useCallback(() => setLastImport(undefined), []),
    dismissError: useCallback(() => setError(undefined), []),
  };
}

export type AppState = ReturnType<typeof useAppState>;
