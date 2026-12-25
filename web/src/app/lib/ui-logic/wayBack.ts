import type { Coordinates, Geocache } from '../geocache/types';
import { distanceMeters } from '../trails/geo';
import { nearestParking } from './parking';

/** A listed parking area farther from the start than this is not where this walk's car is. */
export const PARKING_METERS = 400;

export interface WayBack {
  kind: 'parking' | 'start';
  place: Coordinates;
}

/** The first of a walk's caches, with the parking any of them lists closest to it; undefined without a cache. */
export function startOf(caches: readonly Geocache[]): Geocache | undefined {
  const first = caches.at(0);
  return first && { ...first, parking: nearestParking(caches, first) };
}

/** Where a walk that began at `start` goes back to: the parking kept with it, else the start itself. */
export function wayBack(
  start: Pick<Geocache, 'latitude' | 'longitude' | 'parking'>,
): WayBack {
  const { parking } = start;
  return parking && distanceMeters(parking, start) <= PARKING_METERS
    ? { kind: 'parking', place: parking }
    : { kind: 'start', place: start };
}
