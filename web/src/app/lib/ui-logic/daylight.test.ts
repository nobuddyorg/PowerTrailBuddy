import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { Coordinates } from '../geocache/types';
import {
  nextDaylightStart,
  sunDay,
  walkLight,
  walksInDark,
  type SunDay,
} from './daylight';

const LONDON: Coordinates = { latitude: 51.5074, longitude: -0.1278 };
const SYDNEY: Coordinates = { latitude: -33.8688, longitude: 151.2093 };
const HONOLULU: Coordinates = { latitude: 21.3, longitude: -157.86 };
const TROMSO: Coordinates = { latitude: 69.65, longitude: 18.96 };

const MINUTE = 60_000;
const at = (iso: string) => Date.parse(iso);

/** Published times are to the minute; the equation keeps within two of them at these latitudes. */
function expectNear(actualMs: number, iso: string) {
  expect(Math.abs(actualMs - at(iso))).toBeLessThan(2 * MINUTE);
}

function risesAndSets(sun: SunDay) {
  if (sun.kind !== 'rises') throw new Error(`the sun ${sun.kind}`);
  return sun;
}

describe('sunDay', () => {
  it('matches the published times in London at midsummer', () => {
    // 04:43 and 21:21 British Summer Time.
    const sun = risesAndSets(sunDay(at('2024-06-21T12:00:00Z'), LONDON));
    expectNear(sun.sunriseMs, '2024-06-21T03:43:00Z');
    expectNear(sun.sunsetMs, '2024-06-21T20:21:00Z');
  });

  it('matches them east of Greenwich, south of the equator, where the local day starts the day before in UTC', () => {
    // 05:47 and 20:09 Australian Eastern Daylight Time on 1 January.
    const sun = risesAndSets(sunDay(at('2025-01-01T02:00:00Z'), SYDNEY));
    expectNear(sun.sunriseMs, '2024-12-31T18:47:00Z');
    expectNear(sun.sunsetMs, '2025-01-01T09:09:00Z');
  });

  it('matches them far west, where the local day ends the next day in UTC', () => {
    // 06:35 and 18:42 Hawaii time at the March equinox.
    const sun = risesAndSets(sunDay(at('2025-03-20T22:00:00Z'), HONOLULU));
    expectNear(sun.sunriseMs, '2025-03-20T16:35:00Z');
    expectNear(sun.sunsetMs, '2025-03-21T04:42:00Z');
  });

  it('takes the local day that holds the moment, late at night too', () => {
    const noon = sunDay(at('2024-06-21T12:00:00Z'), LONDON);
    expect(sunDay(at('2024-06-21T23:30:00Z'), LONDON)).toEqual(noon);
    expect(sunDay(at('2024-06-21T00:30:00Z'), LONDON)).toEqual(noon);
  });

  it('knows the polar night and the midnight sun', () => {
    expect(sunDay(at('2025-12-21T12:00:00Z'), TROMSO)).toEqual({
      kind: 'never-rises',
    });
    expect(sunDay(at('2025-06-21T12:00:00Z'), TROMSO)).toEqual({
      kind: 'never-sets',
    });
  });

  it('always puts sunrise before sunset, within the same day', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: at('2000-01-01'), max: at('2100-01-01') }),
        fc.double({ min: -89, max: 89, noNaN: true }),
        fc.double({ min: -180, max: 180, noNaN: true }),
        (moment, latitude, longitude) => {
          const sun = sunDay(moment, { latitude, longitude });
          if (sun.kind !== 'rises') return;
          expect(sun.sunriseMs).toBeLessThan(sun.sunsetMs);
          expect(sun.sunsetMs - sun.sunriseMs).toBeLessThan(24 * 60 * MINUTE);
        },
      ),
    );
  });
});

describe('walkLight', () => {
  // London, 21 June 2024: the sun sets at about 20:21 UTC.
  const sunset = risesAndSets(sunDay(at('2024-06-21T12:00:00Z'), LONDON));
  const startingBefore = (minutesBeforeSunset: number, minutes: number) =>
    walkLight({
      startMs: sunset.sunsetMs - minutesBeforeSunset * MINUTE,
      minutes,
      place: LONDON,
    });

  it('stays in daylight when the walk ends by sunset', () => {
    expect(startingBefore(60, 60)).toEqual({
      kind: 'daylight',
      sunsetMs: sunset.sunsetMs,
    });
  });

  it('warns when the walk ends after sunset', () => {
    expect(startingBefore(60, 61)).toEqual({
      kind: 'ends-after-sunset',
      sunsetMs: sunset.sunsetMs,
    });
  });

  it('is dark from the start at sunset and after it', () => {
    expect(startingBefore(0, 10)).toEqual({
      kind: 'after-sunset',
      sunsetMs: sunset.sunsetMs,
    });
  });

  it('is dark before sunrise', () => {
    expect(
      walkLight({
        startMs: sunset.sunriseMs - MINUTE,
        minutes: 10,
        place: LONDON,
      }),
    ).toEqual({ kind: 'before-sunrise', sunriseMs: sunset.sunriseMs });
    expect(
      walkLight({ startMs: sunset.sunriseMs, minutes: 10, place: LONDON }),
    ).toEqual({ kind: 'daylight', sunsetMs: sunset.sunsetMs });
  });

  it('passes on the midnight sun and the polar night', () => {
    expect(
      walkLight({
        startMs: at('2025-06-21T23:00:00Z'),
        minutes: 600,
        place: TROMSO,
      }),
    ).toEqual({ kind: 'midnight-sun' });
    expect(
      walkLight({
        startMs: at('2025-12-21T12:00:00Z'),
        minutes: 10,
        place: TROMSO,
      }),
    ).toEqual({ kind: 'polar-night' });
  });
});

describe('nextDaylightStart', () => {
  const DAY = 24 * 60 * MINUTE;
  const noon = at('2024-12-15T12:00:00Z');
  const today = risesAndSets(sunDay(noon, LONDON));
  const tomorrow = risesAndSets(sunDay(noon + DAY, LONDON));
  const daylight = (sun: { sunriseMs: number; sunsetMs: number }) =>
    (sun.sunsetMs - sun.sunriseMs) / MINUTE;
  const startAt = (nowMs: number, minutes = 100) =>
    nextDaylightStart({ nowMs, minutes, place: LONDON });
  const spanOf = (sun: typeof today, minutes = 100) => ({
    earliestMs: sun.sunriseMs,
    latestMs: sun.sunsetMs - minutes * MINUTE,
  });

  it('is the rest of the day while a walk still gets back before sunset', () => {
    expect(startAt(noon)).toEqual(spanOf(today));
    const latest = spanOf(today).latestMs;
    expect(startAt(latest)).toEqual(spanOf(today));
    expect(startAt(latest + 1)).toEqual(spanOf(tomorrow));
  });

  it('is the coming day before sunrise, and the next one in the evening', () => {
    expect(startAt(today.sunriseMs - 60 * MINUTE)).toEqual(spanOf(today));
    expect(startAt(today.sunsetMs + 60 * MINUTE)).toEqual(spanOf(tomorrow));
  });

  it('is sunrise alone for a walk as long as the day', () => {
    const minutes = daylight(today);
    const start = startAt(today.sunriseMs - MINUTE, minutes);
    expect(start?.earliestMs).toBe(today.sunriseMs);
    expect(start?.latestMs).toBeCloseTo(today.sunriseMs, 0);
  });

  it('is none for a walk longer than both days', () => {
    const minutes = Math.max(daylight(today), daylight(tomorrow)) + 1;
    expect(startAt(today.sunriseMs - MINUTE, minutes)).toBeUndefined();
  });

  it('is tomorrow for a walk that only fits then, as the days get longer', () => {
    const spring = at('2024-03-20T12:00:00Z');
    const first = risesAndSets(sunDay(spring, LONDON));
    const second = risesAndSets(sunDay(spring + DAY, LONDON));
    const minutes = (daylight(first) + daylight(second)) / 2;
    expect(startAt(first.sunriseMs - MINUTE, minutes)?.earliestMs).toBe(
      second.sunriseMs,
    );
  });

  it('is none where the sun stays up or down, and the first sunrise after the polar night', () => {
    for (const day of ['2025-06-21T12:00:00Z', '2025-12-21T12:00:00Z']) {
      expect(
        nextDaylightStart({ nowMs: at(day), minutes: 10, place: TROMSO }),
      ).toBeUndefined();
    }
    const days = Array.from(
      { length: 60 },
      (_, index) => at('2025-12-21T12:00:00Z') + index * DAY,
    );
    const firstRise = days.find((day) => sunDay(day, TROMSO).kind === 'rises')!;
    const start = nextDaylightStart({
      nowMs: firstRise - DAY,
      minutes: 10,
      place: TROMSO,
    });
    expect(start?.earliestMs).toBe(
      risesAndSets(sunDay(firstRise, TROMSO)).sunriseMs,
    );
  });

  it('never ends before now or before it begins, and lies within two days', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: at('2000-01-01'), max: at('2100-01-01') }),
        fc.integer({ min: 1, max: 900 }),
        fc.double({ min: -89, max: 89, noNaN: true }),
        fc.double({ min: -180, max: 180, noNaN: true }),
        (nowMs, minutes, latitude, longitude) => {
          const start = nextDaylightStart({
            nowMs,
            minutes,
            place: { latitude, longitude },
          });
          if (!start) return;
          expect(start.latestMs).toBeGreaterThanOrEqual(nowMs);
          expect(start.latestMs).toBeGreaterThanOrEqual(start.earliestMs);
          expect(start.latestMs - nowMs).toBeLessThan(2 * DAY);
        },
      ),
    );
  });
});

describe('walksInDark', () => {
  it('is false only in daylight and under the midnight sun', () => {
    expect(walksInDark({ kind: 'daylight', sunsetMs: 0 })).toBe(false);
    expect(walksInDark({ kind: 'midnight-sun' })).toBe(false);
    expect(walksInDark({ kind: 'ends-after-sunset', sunsetMs: 0 })).toBe(true);
    expect(walksInDark({ kind: 'before-sunrise', sunriseMs: 0 })).toBe(true);
    expect(walksInDark({ kind: 'after-sunset', sunsetMs: 0 })).toBe(true);
    expect(walksInDark({ kind: 'polar-night' })).toBe(true);
  });
});
