import type { Geocache } from '../lib/geocache/types';
import { parseTable, tableUrl } from '../lib/routing/osrmTable';
import { retryAfterMs, RoutingError } from '../lib/routing/requestPolicy';

/** An answer still not complete after this is given up, so a stalled connection never blocks the check. */
export const REQUEST_TIMEOUT_MS = 20_000;

/** Every walking distance among the caches, from the routing server; rejects on any failure, a timeout included. */
export async function fetchWalkingDistances(
  caches: readonly Geocache[],
  signal: AbortSignal,
): Promise<[string, number][]> {
  signal.throwIfAborted();
  // AbortSignal.any would do this, but the oldest browsers served lack it.
  const request = new AbortController();
  const abort = () => request.abort();
  const timer = setTimeout(abort, REQUEST_TIMEOUT_MS);
  signal.addEventListener('abort', abort);
  try {
    const response = await fetch(tableUrl(caches), { signal: request.signal });
    if (!response.ok) {
      const retryAfter = response.headers.get('Retry-After');
      throw new RoutingError(
        response.status,
        retryAfterMs(retryAfter, Date.now()),
      );
    }
    return parseTable(caches, await response.json());
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}
