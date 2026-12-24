import type { Geocache } from '../geocache/types';
import { tableUrl } from './osrmTable';

/** FOSSGIS's policy: one request a second at most. */
export const REQUEST_INTERVAL_MS = 1000;

/** Requests per page load: the trails of a few Pocket Queries, never heavy use of a volunteer-run server. */
export const MAX_REQUESTS = 60;

/** Failed requests in a row after which the app stops asking on its own. */
export const MAX_FAILURES = 4;

/** Wait after the first failure in a row; each further one waits RETRY_GROWTH times as long. */
export const RETRY_DELAY_MS = 5000;
export const RETRY_GROWTH = 4;

/** The longest wait taken from the server; setTimeout overflows, and fires at once, past 24 days. */
export const MAX_SERVER_WAIT_MS = 24 * 60 * 60 * 1000;

export type RouteCheck =
  | { status: 'off' }
  /** The requests still needed, never more than this visit may still send. */
  | { status: 'checking'; remaining: number }
  | { status: 'done' }
  | { status: 'unsaved' }
  | { status: 'failed' }
  | { status: 'limited' };

/** A table request, named by its URL so that a batch of the same caches is the same request. */
interface TableRequest {
  url: string;
  caches: readonly Geocache[];
}

export const NO_REQUEST: TableRequest = { url: '', caches: [] };

/** The request to send next: none once requests must stop, the current one while the plan is behind its input, else the plan's first batch. */
export function nextRequest({
  mayRequest,
  planned,
  batches,
  current,
}: {
  mayRequest: boolean;
  planned: boolean;
  batches: readonly (readonly Geocache[])[];
  current: TableRequest;
}): TableRequest {
  if (!mayRequest) return NO_REQUEST;
  if (!planned) return current;
  if (batches.length === 0) return NO_REQUEST;
  return { url: tableUrl(batches[0]), caches: batches[0] };
}

/** Whether this visit may still send a request. */
export function belowRequestCap(requestCount: number): boolean {
  return requestCount < MAX_REQUESTS;
}

/** Whether a failed request is worth another try without the user doing anything. */
export function mayRetry(failures: number): boolean {
  return failures < MAX_FAILURES;
}

/** Milliseconds between a failure, the last of `failures` in a row, and the next try. */
function retryDelay(failures: number): number {
  return failures === 0 ? 0 : RETRY_DELAY_MS * RETRY_GROWTH ** (failures - 1);
}

/** The wait a Retry-After header asks for, in seconds or until a date; 0 without one that can be read. */
export function retryAfterMs(header: string | null, now: number): number {
  // No header reads as 0 seconds.
  const seconds = Number(header);
  const wait = Number.isNaN(seconds)
    ? Date.parse(String(header)) - now
    : seconds * 1000;
  return Math.max(0, Math.min(wait || 0, MAX_SERVER_WAIT_MS));
}

/** An answer of the routing server that is no table, with the wait it asked for. */
export class RoutingError extends Error {
  readonly retryAfter: number;

  constructor(status: number, retryAfter: number) {
    super(`Routing server: ${status}`);
    this.name = 'RoutingError';
    this.retryAfter = retryAfter;
  }
}

/** Points in time on one clock, in milliseconds. */
export interface RequestTimes {
  lastRequestAt: number;
  lastFailureAt: number;
  /** The server asked for nothing before this. */
  notBefore: number;
}

export const NO_REQUEST_YET: RequestTimes = {
  lastRequestAt: -Infinity,
  lastFailureAt: -Infinity,
  notBefore: -Infinity,
};

/** The times after a failure: a server that asked for a wait gets it, whatever starts the next try. */
export function afterFailure(
  times: RequestTimes,
  { error, now }: { error: unknown; now: number },
): RequestTimes {
  const wait = error instanceof RoutingError ? error.retryAfter : 0;
  return { ...times, lastFailureAt: now, notBefore: now + wait };
}

/** Milliseconds to wait before the next request may go: REQUEST_INTERVAL_MS after the last one, longer after failures. */
export function nextRequestDelay(
  { lastRequestAt, lastFailureAt, notBefore }: RequestTimes,
  { failures, now }: { failures: number; now: number },
): number {
  const earliest = Math.max(
    lastRequestAt + REQUEST_INTERVAL_MS,
    lastFailureAt + retryDelay(failures),
    notBefore,
  );
  return Math.max(0, earliest - now);
}

/** The route status: off wins, then nothing left, stored or not, then a failure, then the cap. */
export function checkOf({
  enabled,
  failures,
  unsaved,
  remaining,
  requestCount,
}: {
  enabled: boolean;
  /** Failed requests in a row, up to now. */
  failures: number;
  /** Stored distances could not be read, or an answer not stored. */
  unsaved: boolean;
  remaining: number;
  requestCount: number;
}): RouteCheck {
  if (!enabled) return { status: 'off' };
  if (remaining === 0) return { status: unsaved ? 'unsaved' : 'done' };
  if (failures > 0) return { status: 'failed' };
  if (!belowRequestCap(requestCount)) return { status: 'limited' };
  return {
    status: 'checking',
    remaining: Math.min(remaining, MAX_REQUESTS - requestCount),
  };
}
