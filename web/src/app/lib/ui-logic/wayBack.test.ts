import { describe, expect, it } from 'vitest';

import { distanceMeters, EARTH_RADIUS_METERS } from '../trails/geo';
import { makeCache } from './ui.test-support';
import { PARKING_METERS, wayBack } from './wayBack';

describe('wayBack', () => {
  // On the equator, where degrees of latitude give these distances to the last bit.
  const start = { latitude: 0, longitude: 9.5 };
  /** A spot this far due north of the start. */
  const north = (meters: number) => ({
    latitude: (meters / EARTH_RADIUS_METERS) * (180 / Math.PI),
    longitude: start.longitude,
  });

  it('leads to the listed parking closest to the start', () => {
    const near = north(100);
    const caches = [
      makeCache({ parking: north(300) }),
      makeCache({ parking: near }),
    ];
    expect(wayBack(start, caches)).toEqual({ kind: 'parking', place: near });
  });

  it('leads to the start where no cache lists parking', () => {
    expect(wayBack(start, [makeCache()])).toEqual({
      kind: 'start',
      place: start,
    });
  });

  it('leads to the start where the only parking is out of its reach, as at the other end', () => {
    const kindAt = (meters: number) =>
      wayBack(start, [makeCache({ parking: north(meters) })]).kind;
    expect(distanceMeters(north(PARKING_METERS), start)).toBe(PARKING_METERS);
    expect(kindAt(PARKING_METERS)).toBe('parking');
    expect(kindAt(PARKING_METERS + 1)).toBe('start');
  });
});
