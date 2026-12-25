import { describe, expect, it } from 'vitest';

import { distanceMeters, EARTH_RADIUS_METERS } from '../trails/geo';
import { makeCache } from './ui.test-support';
import { PARKING_METERS, startOf, wayBack } from './wayBack';

// On the equator, where degrees of latitude give these distances to the last bit.
const START = { latitude: 0, longitude: 9.5 };
/** A spot this far due north of the start. */
const north = (meters: number) => ({
  latitude: (meters / EARTH_RADIUS_METERS) * (180 / Math.PI),
  longitude: START.longitude,
});

describe('startOf', () => {
  it('is the first cache, with the parking any of them lists closest to it', () => {
    const near = north(100);
    const first = makeCache({ ...START, code: 'GC1', parking: north(300) });
    const caches = [first, makeCache({ code: 'GC2', parking: near })];
    expect(startOf(caches)).toEqual({ ...first, parking: near });
  });

  it('stays where the walk began, with parking listed since, or the one it had', () => {
    const near = north(100);
    const far = north(300);
    const began = makeCache({ ...START, code: 'GC1', parking: near });
    const next = makeCache({ code: 'GC2', parking: far });
    expect(startOf([next], began)).toEqual(began);
    const unparked = { ...began, parking: undefined };
    expect(startOf([next], unparked)).toEqual({ ...began, parking: far });
    expect(startOf([], unparked)).toEqual(unparked);
  });

  it('takes the parking the start lists now over the one it listed when the walk began', () => {
    const began = makeCache({ ...START, code: 'GC1', parking: north(100) });
    const moved = { ...began, parking: north(300) };
    expect(startOf([moved], began)).toEqual(moved);
    const unparked = makeCache({ code: 'GC3' });
    expect(startOf([moved, unparked], began)).toEqual(moved);
    const unlisted = { ...began, parking: undefined };
    const other = makeCache({ code: 'GC2', parking: north(300) });
    expect(startOf([unlisted], began)).toEqual(began);
    expect(startOf([unlisted, other], began)).toEqual(began);
  });

  it('is nothing without a cache', () => {
    expect(startOf([])).toBeUndefined();
  });
});

describe('wayBack', () => {
  it('leads to the start where no parking is known', () => {
    expect(wayBack(START)).toEqual({ kind: 'start', place: START });
  });

  it('leads to the parking, unless it is out of reach, as at the other end', () => {
    const at = (meters: number) =>
      wayBack({ ...START, parking: north(meters) });
    expect(distanceMeters(north(PARKING_METERS), START)).toBe(PARKING_METERS);
    expect(at(PARKING_METERS)).toEqual({
      kind: 'parking',
      place: north(PARKING_METERS),
    });
    expect(at(PARKING_METERS + 1).kind).toBe('start');
  });
});
