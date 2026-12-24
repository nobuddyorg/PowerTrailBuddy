import { distanceMeters } from '../trails/geo';
import type { Coordinates, Geocache } from './types';

/** An additional waypoint of type Parking Area; its name is upper-cased. */
export interface ParkingArea extends Coordinates {
  name: string;
  /** The upper-cased code of the cache it belongs to; absent when the file does not say. */
  parent?: string;
}

const PARKING_AREA = /(?:^|\|)parking area$/;

/** True for a `<sym>` or `<type>` naming a parking area: 'Parking Area' or 'Waypoint|Parking Area'. */
export function namesParkingArea(text: string): boolean {
  return PARKING_AREA.test(text.trim().toLowerCase());
}

// Geocaching.com names a cache's waypoints by swapping the code's two-letter prefix: GC1ABCD → PK1ABCD.
function suffixKeyOf(name: string): string {
  return `*${name.slice(2)}`;
}

const NO_SUFFIX = suffixKeyOf('');

/** The areas by the code of the cache they name, or by the suffix they share with it when they name none. */
function groupByOwner(
  parkingAreas: readonly ParkingArea[],
): Map<string, ParkingArea[]> {
  const byOwner = new Map<string, ParkingArea[]>();
  for (const area of parkingAreas) {
    const owner = area.parent ?? suffixKeyOf(area.name);
    if (owner === NO_SUFFIX) continue;
    const group = byOwner.get(owner) ?? [];
    group.push(area);
    byOwner.set(owner, group);
  }
  return byOwner;
}

function nearest(
  cache: Coordinates,
  candidates: readonly ParkingArea[],
): Coordinates {
  const { latitude, longitude } = candidates.reduce((best, candidate) =>
    distanceMeters(cache, candidate) < distanceMeters(cache, best)
      ? candidate
      : best,
  );
  return { latitude, longitude };
}

/** Each cache with the nearest of its own parking areas, or without parking when none is given. */
export function withParking(
  caches: readonly Geocache[],
  parkingAreas: readonly ParkingArea[],
): Geocache[] {
  const byOwner = groupByOwner(parkingAreas);
  return caches.map((cache) => {
    const candidates = [cache.code, suffixKeyOf(cache.code)].flatMap(
      (owner) => byOwner.get(owner) ?? [],
    );
    if (candidates.length > 0) {
      return { ...cache, parking: nearest(cache, candidates) };
    }
    const withoutParking = { ...cache };
    delete withoutParking.parking;
    return withoutParking;
  });
}
