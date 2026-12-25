import {
  clear,
  createStore,
  del,
  delMany,
  get,
  getMany,
  keys,
  set,
  update,
  type UseStore,
} from 'idb-keyval';

import {
  mergeCaches,
  type IncomingCaches,
  type MergedCaches,
} from '../lib/geocache/mergeCaches';
import type { Geocache } from '../lib/geocache/types';
import type { TrailSettings } from '../lib/trails/types';
import {
  isPairAmong,
  type WalkingDistances,
} from '../lib/trails/walkingDistances';
import { TRAIL_SORTS, type TrailSort } from '../lib/ui-logic/trailSort';
import type { WalkState } from '../lib/walk/walk';
import { sanitizeSettings } from './sanitizeSettings';

// The only module that imports idb-keyval (dependency-cruiser's storage-behind-data-layer); keys: docs/reference/architecture.md.

// createStore opens nothing until the first call, so importing this during the static prerender is safe.
const opened = createStore('powertrailbuddy', 'state');
// Async, so a browser that refuses by throwing at once is a rejection like any other refusal.
const store: UseStore = async (mode, use) => opened(mode, use);

const KEYS = {
  caches: 'caches',
  settings: 'settings',
  locallyFound: 'locally-found',
  walk: 'walk',
  ignored: 'ignored',
  preferences: 'preferences',
  lastImport: 'last-import',
  // The start of the keys, one for each answer of the router.
  walkingDistances: 'path-walking-distances',
} as const;

// Written by older builds: 'walking-distances' left out the way from each cache to the path.
const RETIRED_KEYS = ['walking-distances'];

export interface UiPreferences {
  sort: TrailSort;
  /** Imported caches that belong to no trail, drawn dimmed on the map. */
  showOtherCaches: boolean;
  /** Opted in to sending trail caches' coordinates to the routing server for walking distances. */
  walkingRoutes: boolean;
}

export const DEFAULT_PREFERENCES: UiPreferences = {
  sort: 'rate',
  showOtherCaches: true,
  walkingRoutes: false,
};

export interface ImportInfo {
  /** ISO date-time of the last import. */
  at: string;
  cacheCount: number;
  fileNames: string[];
  /** ISO date-time of the latest removal of a query since. */
  removedAt?: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isString = (value: unknown): value is string => typeof value === 'string';

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(isString);

const OUTCOMES: readonly unknown[] = ['found', 'dnf', 'skipped'];

const isRecordedOutcome = (value: unknown): boolean =>
  isRecord(value) && OUTCOMES.includes(value.outcome) && isString(value.at);

// A walk in an unreadable shape, an older build's included, is dropped rather than resumed half-broken.
function isWalkState(value: unknown): value is WalkState {
  return (
    isRecord(value) &&
    isString(value.trailId) &&
    isStringArray(value.codes) &&
    isString(value.startedAt) &&
    isRecord(value.outcomes) &&
    Object.values(value.outcomes).every(isRecordedOutcome) &&
    isStringArray(value.history)
  );
}

function codesOf(stored: unknown): Set<string> {
  return new Set(Array.isArray(stored) ? stored.filter(isString) : []);
}

async function loadCodes(key: string): Promise<Set<string>> {
  return codesOf(await get(key, store));
}

// Read, changed and written in one transaction, so another open window's marks in between are kept.
function updateCodes(
  key: string,
  change: (codes: Set<string>) => ReadonlySet<string>,
): Promise<void> {
  return update(key, (stored: unknown) => [...change(codesOf(stored))], store);
}

// Caches stored before owner, hint, logs and sources were read get them empty, so the UI never meets a missing field.
function withLaterFields(cache: Record<string, unknown>): Geocache {
  return {
    placedBy: '',
    hint: '',
    recentLogs: [],
    ...cache,
    // No sources: a later import of any query keeps the cache rather than guessing which query it came from.
    sources: isStringArray(cache.sources) ? cache.sources : [],
  } as unknown as Geocache;
}

function cachesOf(stored: unknown): Geocache[] {
  return Array.isArray(stored)
    ? stored.filter(isRecord).map(withLaterFields)
    : [];
}

export async function loadCaches(): Promise<Geocache[]> {
  return cachesOf(await get(KEYS.caches, store));
}

/** Merges an import into the stored caches in one transaction, so an import from another open window is kept too; the routed distances of caches gone or moved go after it. */
export async function mergeIntoStoredCaches(
  incoming: IncomingCaches,
): Promise<MergedCaches> {
  // Set by the updater, which idb-keyval runs before the write it resolves on.
  let merged!: MergedCaches;
  await update(
    KEYS.caches,
    (stored: unknown) => {
      merged = mergeCaches(cachesOf(stored), incoming);
      return merged.caches;
    },
    store,
  );
  // Left over, they only take space, so a refusal needs no notice: the next import tries again.
  pruneWalkingDistances(merged.caches).catch(() => {});
  return merged;
}

/** Stored settings with the defaults filled in for anything missing, and anything out of range clamped. */
export async function loadSettings(): Promise<TrailSettings> {
  return sanitizeSettings(await get(KEYS.settings, store));
}

export function saveSettings(settings: TrailSettings): Promise<void> {
  return set(KEYS.settings, settings, store);
}

/** Codes the user marked found in this app, on top of what the Pocket Query says. */
export function loadLocallyFound(): Promise<Set<string>> {
  return loadCodes(KEYS.locallyFound);
}

export function updateLocallyFound(
  change: (codes: Set<string>) => ReadonlySet<string>,
): Promise<void> {
  return updateCodes(KEYS.locallyFound, change);
}

/** Codes the user never wants in a trail. */
export function loadIgnored(): Promise<Set<string>> {
  return loadCodes(KEYS.ignored);
}

export function updateIgnored(
  change: (codes: Set<string>) => ReadonlySet<string>,
): Promise<void> {
  return updateCodes(KEYS.ignored, change);
}

function walkOf(stored: unknown): WalkState | undefined {
  return isWalkState(stored) ? stored : undefined;
}

export async function loadWalk(): Promise<WalkState | undefined> {
  return walkOf(await get(KEYS.walk, store));
}

/** undefined ends the walk and removes it. */
export function saveWalk(state: WalkState | undefined): Promise<void> {
  return state === undefined
    ? del(KEYS.walk, store)
    : set(KEYS.walk, state, store);
}

/** Changes the stored walk in one transaction, so what another open window recorded is kept; answers what is stored now. */
export async function updateWalk(
  change: (stored: WalkState | undefined) => WalkState | undefined,
): Promise<WalkState | undefined> {
  // Set by the updater, which idb-keyval runs before the write it resolves on.
  let changed: WalkState | undefined;
  await update(
    KEYS.walk,
    (stored: unknown) => {
      changed = change(walkOf(stored));
      return changed;
    },
    store,
  );
  return changed;
}

/** Each preference that is missing or unreadable at its default. */
function preferencesOf(stored: unknown): UiPreferences {
  const value = isRecord(stored) ? stored : {};
  return {
    sort: (TRAIL_SORTS as readonly unknown[]).includes(value.sort)
      ? (value.sort as TrailSort)
      : DEFAULT_PREFERENCES.sort,
    showOtherCaches:
      typeof value.showOtherCaches === 'boolean'
        ? value.showOtherCaches
        : DEFAULT_PREFERENCES.showOtherCaches,
    walkingRoutes:
      typeof value.walkingRoutes === 'boolean'
        ? value.walkingRoutes
        : DEFAULT_PREFERENCES.walkingRoutes,
  };
}

export async function loadPreferences(): Promise<UiPreferences> {
  return preferencesOf(await get(KEYS.preferences, store));
}

/** Stores only what changed, so an outdated window never turns walking routes back on. */
export function updatePreferences(
  change: Partial<UiPreferences>,
): Promise<void> {
  return update(
    KEYS.preferences,
    (stored: unknown) => ({ ...preferencesOf(stored), ...change }),
    store,
  );
}

export async function loadImportInfo(): Promise<ImportInfo | undefined> {
  const stored: unknown = await get(KEYS.lastImport, store);
  if (
    !isRecord(stored) ||
    !isString(stored.at) ||
    !isStringArray(stored.fileNames)
  )
    return undefined;
  return {
    at: stored.at,
    cacheCount: Number.isFinite(stored.cacheCount)
      ? (stored.cacheCount as number)
      : 0,
    fileNames: stored.fileNames,
    ...(isString(stored.removedAt) && { removedAt: stored.removedAt }),
  };
}

export function saveImportInfo(info: ImportInfo): Promise<void> {
  return set(KEYS.lastImport, info, store);
}

/** Tells another open window, on the record stored now, that caches went; none is made where another window cleared everything. */
export function markQueryRemoved(removedAt: string): Promise<void> {
  return update(
    KEYS.lastImport,
    (stored: unknown) =>
      isRecord(stored) ? { ...stored, removedAt } : undefined,
    store,
  );
}

const isWalkingMeters = (value: unknown): value is number =>
  typeof value === 'number' && value >= 0;

function walkingDistancesFrom(stored: unknown): Map<string, number> {
  if (!(stored instanceof Map)) return new Map();
  return new Map(
    [...stored].filter(
      (entry): entry is [string, number] =>
        isString(entry[0]) && isWalkingMeters(entry[1]),
    ),
  );
}

async function answerKeys(): Promise<string[]> {
  return (await keys<string>(store)).filter((key) =>
    key.startsWith(KEYS.walkingDistances),
  );
}

/** Routed walking distances kept from earlier answers; Infinity, which IndexedDB keeps, where no path joins a pair. */
export async function loadWalkingDistances(): Promise<WalkingDistances> {
  const answers = await getMany<unknown>(await answerKeys(), store);
  return new Map(
    answers.flatMap((stored) => [...walkingDistancesFrom(stored)]),
  );
}

/** Keeps one answer's distances under a key of their own, so storing them never rewrites the ones kept before. */
export function addWalkingDistances(
  entries: readonly [string, number][],
): Promise<void> {
  return set(
    `${KEYS.walkingDistances}/${crypto.randomUUID()}`,
    new Map(entries),
    store,
  );
}

/** Forgets the routed distances of caches no longer stored, or no longer where they were. */
async function pruneWalkingDistances(
  caches: readonly Geocache[],
): Promise<void> {
  const isKept = isPairAmong(caches);
  const keptOf = (stored: unknown) =>
    new Map([...walkingDistancesFrom(stored)].filter(([pair]) => isKept(pair)));
  const names = await answerKeys();
  const answers = await getMany<unknown>(names, store);
  const stale = names.filter(
    (_name, index) =>
      keptOf(answers[index]).size < walkingDistancesFrom(answers[index]).size,
  );
  // Read again in the transaction that writes, so a clear in between brings nothing back.
  await Promise.all(stale.map((name) => update(name, keptOf, store)));
}

/** Everything this app stored, which is all this object store holds. */
export function clearAllData(): Promise<void> {
  return clear(store);
}

/** Drops what older builds stored and this one never reads. */
export function dropRetiredData(): Promise<void> {
  return delMany(RETIRED_KEYS, store);
}
