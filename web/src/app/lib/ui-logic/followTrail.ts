import type { Trail } from '../trails/types';

/** A trail as it was when it was opened. */
export interface OpenedTrail {
  trailId: string;
  /** The codes of its caches then. */
  codes: readonly string[];
}

/** What has become of an opened trail; `rank` is its 1-based position in findTrails' order. */
export type FollowedTrail =
  { kind: 'open'; trail: Trail; rank: number } | { kind: 'gone' };

/** The position of the trail holding the most of `codes`, the best ranked on a tie; -1 when none continues the opened one. */
function successorIndex(
  trails: readonly Trail[],
  codes: ReadonlySet<string>,
): number {
  let successor = -1;
  let mostShared = 0;
  trails.forEach(({ caches }, index) => {
    const shared = caches.filter((cache) => codes.has(cache.code)).length;
    // A neighbour that took in a few stray caches is another trail; half of either one's caches make it the same.
    const continues = 2 * shared >= Math.min(codes.size, caches.length);
    if (continues && shared > mostShared) {
      successor = index;
      mostShared = shared;
    }
  });
  return successor;
}

/** The trail in the direction most of `codes` run in it: without one cache, the search can start at the other end. */
function facingAsOpened(trail: Trail, codes: readonly string[]): Trail {
  const places = trail.caches
    .map((cache) => codes.indexOf(cache.code))
    .filter((place) => place !== -1);
  const forwardSteps = places
    .slice(1)
    .reduce((sum, place, index) => sum + Math.sign(place - places[index]), 0);
  return forwardSteps < 0
    ? { ...trail, caches: [...trail.caches].reverse() }
    : trail;
}

/** The trail with the opened one's id, else the one its caches went to, the way round it was opened: a find, an ignored cache or a routing answer changes the id. */
export function followTrail(
  trails: readonly Trail[],
  { trailId, codes }: OpenedTrail,
): FollowedTrail {
  const sameId = trails.findIndex((trail) => trail.id === trailId);
  const index = sameId === -1 ? successorIndex(trails, new Set(codes)) : sameId;
  return index === -1
    ? { kind: 'gone' }
    : {
        kind: 'open',
        trail: facingAsOpened(trails[index], codes),
        rank: index + 1,
      };
}
