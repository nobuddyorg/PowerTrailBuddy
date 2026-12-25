import type { Coordinates, Geocache } from '../geocache/types';
import { distanceMeters } from '../trails/geo';
import { nearestParking } from './parking';

/** A listed parking area farther from the start than this is not where this walk's car is. */
export const PARKING_METERS = 400;

export interface WayBack {
  kind: 'parking' | 'start';
  place: Coordinates;
}

/** Where a walk through these caches began, else its first cache, with the parking listed closest to there; undefined without either. */
export function startOf(
  caches: readonly Geocache[],
  began?: Geocache,
): Geocache | undefined {
  const start = began ?? caches.at(0);
  if (!start) return undefined;
  // An import during the walk can have dropped the start, or the file that listed its parking.
  const listsParking = caches.some(
    ({ code, parking }) => code === start.code && parking,
  );
  const listing = listsParking ? caches : [start, ...caches];
  return { ...start, parking: nearestParking(listing, start) };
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
