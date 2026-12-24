import { readFileSync } from 'node:fs';
import { vi } from 'vitest';

import { fakeCacheStorage } from './data/cacheStorage.test-support';

const source = readFileSync(
  new URL('../../public/sw.js', import.meta.url),
  'utf8',
);

export const ORIGIN = 'https://example.test';
const SCRIPT_URL = `${ORIGIN}/PowerTrailBuddy/sw.js?build=b1`;

interface Worker {
  origin: string;
  basePath: string;
}
type Strategy =
  'pass-through' | 'share' | 'cache-first' | 'network-first' | 'tile';
interface RequestShape {
  url: string;
  method: string;
  mode: string;
}
interface FakeEvent {
  request?: Request;
  respondWith: (response: Promise<Response>) => void;
  waitUntil: (work: Promise<unknown>) => void;
}

interface WorkerScript {
  CACHE_NAME: string;
  WORKER: Worker;
  MAX_SHARED_FILES: number;
  MAX_SHARED_BYTES: number;
  SHARED_FILES_CACHE: string;
  SHARE_FILES_FIELD: string;
  MAX_TILES: number;
  MAX_TILE_AGE_MS: number;
  NETWORK_TIMEOUT_MS: number;
  cacheNameFor: (search: string) => string;
  basePathFor: (workerPathname: string) => string;
  isOwnShellCache: (key: string) => boolean;
  isStaleCache: (key: string, kept: string[]) => boolean;
  shellCachesToKeep: (
    current: string,
    active: { scriptURL: string } | null,
  ) => string[];
  strategyFor: (request: RequestShape, worker: Worker) => Strategy;
  sharedFilePath: (basePath: string, index: number, name: string) => string;
  sharedFilesWithinLimits: (values: (File | string)[]) => File[];
  receiveShare: (request: Request) => Promise<Response>;
  cacheFirst: (request: Request) => Promise<Response>;
  networkFirst: (request: Request, timeoutMs?: number) => Promise<Response>;
  settlesWithin: <T>(promise: Promise<T>, timeoutMs: number) => Promise<T>;
  tileFirst: (
    request: Request,
    options: { now: number; waitUntil: (work: Promise<unknown>) => void },
  ) => Promise<Response>;
  evictOldTiles: (cache: Cache, maxTiles: number) => Promise<void>;
}

const EXPORTED = [
  'CACHE_NAME',
  'WORKER',
  'MAX_SHARED_FILES',
  'MAX_SHARED_BYTES',
  'SHARED_FILES_CACHE',
  'SHARE_FILES_FIELD',
  'MAX_TILES',
  'MAX_TILE_AGE_MS',
  'NETWORK_TIMEOUT_MS',
  'cacheNameFor',
  'basePathFor',
  'isOwnShellCache',
  'isStaleCache',
  'shellCachesToKeep',
  'strategyFor',
  'sharedFilePath',
  'sharedFilesWithinLimits',
  'receiveShare',
  'cacheFirst',
  'networkFirst',
  'settlesWithin',
  'tileFirst',
  'evictOldTiles',
];

/** An in-memory Cache Storage as the worker's `caches`, resolving relative URLs against the script. */
export function installCaches(options: { refusePut?: boolean } = {}) {
  const fake = fakeCacheStorage({ baseUrl: SCRIPT_URL, ...options });
  vi.stubGlobal('caches', fake.storage);
  return fake;
}

interface LoadOptions {
  scriptUrl?: string;
  /** The script of the worker this one replaces, the active one while it installs. */
  replacing?: string;
}

// sw.js is a plain script with no import path, so the whole source runs against a fake `self` and its names are returned.
export function loadWorker({
  scriptUrl = SCRIPT_URL,
  replacing,
}: LoadOptions = {}) {
  const listeners = new Map<string, (event: FakeEvent) => void>();
  const self = {
    location: new URL(scriptUrl),
    registration: {
      active: replacing === undefined ? null : { scriptURL: replacing },
    },
    addEventListener: (type: string, listener: (event: FakeEvent) => void) =>
      listeners.set(type, listener),
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn(() => Promise.resolve()) },
  };
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- sw.js exports nothing; evaluating its source is the only way in
  const factory = new Function(
    'self',
    `${source}\nreturn { ${EXPORTED.join(', ')} };`,
  ) as (scope: typeof self) => WorkerScript;
  return { worker: factory(self), self, listeners };
}

/** A fetch that answers only when the test says so, as on one bar of signal. */
export function hangingFetch() {
  let answer: (response: Response) => void = () => {};
  const fetch = vi.fn(
    () =>
      new Promise<Response>((resolve) => {
        answer = resolve;
      }),
  );
  vi.stubGlobal('fetch', fetch);
  return { fetch, answer: (response: Response) => answer(response) };
}

/** A share target POST as the browser sends it, the files under `field`. */
export function sharePost(files: File[], field = 'files') {
  const form = new FormData();
  for (const file of files) form.append(field, file);
  return new Request(`${ORIGIN}/PowerTrailBuddy/share-target/`, {
    method: 'POST',
    body: form,
  });
}
