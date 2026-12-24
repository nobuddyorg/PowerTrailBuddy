import type { Geocache } from '../geocache/types';
import { distanceMeters } from '../trails/geo';

/** Caches per routing request: one request answers every pair among them. */
export const BATCH_SIZE = 50;

export type Pair = readonly [Geocache, Geocache];

/** The caches each cache still needs a route to, the most wanted cache first. */
type OpenPairs = Map<Geocache, Set<Geocache>>;

/** The caches the cache still needs a route to, an empty set put in place where there is none yet. */
function partnersOf(open: OpenPairs, cache: Geocache): Set<Geocache> {
  const known = open.get(cache);
  if (known) return known;
  const partners = new Set<Geocache>();
  open.set(cache, partners);
  return partners;
}

function openPairsOf(pairs: readonly Pair[]): OpenPairs {
  const open: OpenPairs = new Map();
  for (const [from, to] of pairs) {
    partnersOf(open, from).add(to);
    partnersOf(open, to).add(from);
  }
  return open;
}

/** The cache with the most open pairs into the batch, the first to join on a tie. */
function mostJoined(
  joins: ReadonlyMap<Geocache, number>,
): Geocache | undefined {
  let chosen: Geocache | undefined;
  let most = 0;
  for (const [cache, count] of joins) {
    if (count > most) {
      chosen = cache;
      most = count;
    }
  }
  return chosen;
}

/** One batch, grown from the most wanted cache by whichever cache closes the most open pairs, then from the next most wanted. */
function growBatch(open: OpenPairs): Set<Geocache> {
  const batch = new Set<Geocache>();
  const joins = new Map<Geocache, number>();
  const add = (cache: Geocache) => {
    batch.add(cache);
    joins.delete(cache);
    for (const partner of partnersOf(open, cache))
      if (!batch.has(partner))
        joins.set(partner, (joins.get(partner) ?? 0) + 1);
  };
  // A seed already in the batch adds nothing: all it still needs a route to is in there with it.
  for (const [seed] of open) {
    // A seed alone in the last place would route nothing.
    if (batch.size > BATCH_SIZE - 2) return batch;
    let next: Geocache | undefined = seed;
    while (next !== undefined && batch.size < BATCH_SIZE) {
      add(next);
      next = mostJoined(joins);
    }
  }
  return batch;
}

/** Takes the pairs the batch answers out of the open ones. */
function close(open: OpenPairs, batch: ReadonlySet<Geocache>): void {
  for (const cache of batch) {
    const partners = partnersOf(open, cache);
    for (const partner of partners)
      if (batch.has(partner)) partners.delete(partner);
    if (partners.size === 0) open.delete(cache);
  }
}

/** Up to maxBatches batches of at most BATCH_SIZE caches, those of the first pairs first; fewer than that hold every pair. */
export function coverPairs(
  pairs: readonly Pair[],
  maxBatches: number,
): Geocache[][] {
  const open = openPairsOf(pairs);
  const batches: Geocache[][] = [];
  while (open.size > 0 && batches.length < maxBatches) {
    const batch = growBatch(open);
    close(open, batch);
    batches.push([...batch]);
  }
  return batches;
}

/** The batch with its free places given to the caches nearest to it: the legs a changed order is likely to walk. */
export function filledUp(
  batch: readonly Geocache[],
  caches: readonly Geocache[],
): readonly Geocache[] {
  if (batch.length === BATCH_SIZE) return batch;
  const taken = new Set(batch);
  const nearest = caches
    .filter((cache) => !taken.has(cache))
    .map((cache) => ({
      cache,
      meters: Math.min(...batch.map((other) => distanceMeters(cache, other))),
    }))
    .sort((a, b) => a.meters - b.meters)
    .slice(0, BATCH_SIZE - batch.length);
  return [...batch, ...nearest.map(({ cache }) => cache)];
}
