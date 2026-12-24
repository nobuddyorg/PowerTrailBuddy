import type { Coordinates, Geocache } from '../geocache/types';
import { distanceMeters } from '../trails/geo';
import { nearestParking } from './parking';

/** A listed parking area farther from the start than this is not where this walk's car is. */
export const PARKING_METERS = 400;

export interface WayBack {
  kind: 'parking' | 'start';
  place: Coordinates;
}

/** Where a walk that began at `start` goes back to: the parking its caches list closest to there, else the start itself. */
export function wayBack(
  start: Coordinates,
  caches: readonly Geocache[],
): WayBack {
  const parking = nearestParking(caches, start);
  return parking && distanceMeters(parking, start) <= PARKING_METERS
    ? { kind: 'parking', place: parking }
    : { kind: 'start', place: start };
}
