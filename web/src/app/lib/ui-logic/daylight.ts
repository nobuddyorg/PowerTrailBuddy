import type { Coordinates } from '../geocache/types';

// The sunrise equation (en.wikipedia.org/wiki/Sunrise_equation): within a few minutes away from the poles.

const MILLISECONDS_PER_DAY = 86_400_000;
const UNIX_EPOCH_JULIAN_DAY = 2_440_587.5;
const J2000_JULIAN_DAY = 2_451_545;
/** The sun's centre this far below the horizon: refraction plus its radius. */
const HORIZON_DEGREES = -0.833;
const AXIAL_TILT_DEGREES = 23.4397;
/** The argument of perihelion, 102.9372°, plus the half turn from the sun's place seen from Earth. */
const PERIHELION_FROM_EARTH_DEGREES = 282.9372;

/** acos is out of range on a day the sun stays down (cosine above 1) or up (below −1); keyed by the cosine's sign. */
const SUN_ALL_DAY: Record<number, SunDay> = {
  [1]: { kind: 'never-rises' },
  [-1]: { kind: 'never-sets' },
};

const radians = (degrees: number) => (degrees * Math.PI) / 180;
const degrees = (angle: number) => (angle * 180) / Math.PI;

const daysSinceJ2000 = (atMs: number) =>
  atMs / MILLISECONDS_PER_DAY + UNIX_EPOCH_JULIAN_DAY - J2000_JULIAN_DAY;

const millisecondsAt = (days: number) =>
  (days + J2000_JULIAN_DAY - UNIX_EPOCH_JULIAN_DAY) * MILLISECONDS_PER_DAY;

/** The sun on the local solar day around `atMs`: rise and set, or up or down all day. */
export type SunDay =
  | { kind: 'rises'; sunriseMs: number; sunsetMs: number }
  | { kind: 'never-sets' }
  | { kind: 'never-rises' };

/** Sunrise and sunset of the solar day (midnight to midnight, local mean time) that holds `atMs`. */
export function sunDay(atMs: number, place: Coordinates): SunDay {
  // Days from J2000 count from noon at Greenwich; local solar noon comes longitude/360 days earlier in the east.
  const day = Math.round(daysSinceJ2000(atMs) + place.longitude / 360);
  const meanNoon = day - place.longitude / 360;
  const anomaly = radians(357.5291 + 0.98560028 * meanNoon);
  // The equation of the centre's first term; the others move sunset by seconds.
  const centre = 1.9148 * Math.sin(anomaly);
  const eclipticLongitude = radians(
    degrees(anomaly) + centre + PERIHELION_FROM_EARTH_DEGREES,
  );
  const transit =
    meanNoon +
    0.0053 * Math.sin(anomaly) -
    0.0069 * Math.sin(2 * eclipticLongitude);
  const declination = Math.asin(
    Math.sin(eclipticLongitude) * Math.sin(radians(AXIAL_TILT_DEGREES)),
  );
  const latitude = radians(place.latitude);
  const cosHourAngle =
    (Math.sin(radians(HORIZON_DEGREES)) -
      Math.sin(latitude) * Math.sin(declination)) /
    (Math.cos(latitude) * Math.cos(declination));
  const hourAngle = Math.acos(cosHourAngle);
  if (Number.isNaN(hourAngle)) return SUN_ALL_DAY[Math.sign(cosHourAngle)];
  const halfDay = degrees(hourAngle) / 360;
  return {
    kind: 'rises',
    sunriseMs: millisecondsAt(transit - halfDay),
    sunsetMs: millisecondsAt(transit + halfDay),
  };
}

/** A walk started now against the daylight where it is. */
export type WalkLight =
  | { kind: 'daylight'; sunsetMs: number }
  | { kind: 'ends-after-sunset'; sunsetMs: number }
  | { kind: 'before-sunrise'; sunriseMs: number }
  | { kind: 'after-sunset'; sunsetMs: number }
  | { kind: 'midnight-sun' }
  | { kind: 'polar-night' };

/** Whether a walk from `startMs` for `minutes` at `place` stays in daylight, and if not, where the dark begins. */
export function walkLight({
  startMs,
  minutes,
  place,
}: {
  startMs: number;
  minutes: number;
  place: Coordinates;
}): WalkLight {
  const sun = sunDay(startMs, place);
  if (sun.kind === 'never-sets') return { kind: 'midnight-sun' };
  if (sun.kind === 'never-rises') return { kind: 'polar-night' };
  const { sunriseMs, sunsetMs } = sun;
  if (startMs < sunriseMs) return { kind: 'before-sunrise', sunriseMs };
  if (startMs >= sunsetMs) return { kind: 'after-sunset', sunsetMs };
  const endMs = startMs + minutes * 60_000;
  return endMs > sunsetMs
    ? { kind: 'ends-after-sunset', sunsetMs }
    : { kind: 'daylight', sunsetMs };
}

/** The next span of starts from which a walk of `minutes` stays between sunrise and sunset, today's or tomorrow's. */
export interface DaylightStart {
  /** Sunrise; already past while the span is open. */
  earliestMs: number;
  latestMs: number;
}

/** Undefined when no start today or tomorrow keeps the walk in daylight, or the sun rises on neither. */
export function nextDaylightStart({
  nowMs,
  minutes,
  place,
}: {
  nowMs: number;
  minutes: number;
  place: Coordinates;
}): DaylightStart | undefined {
  for (const dayMs of [nowMs, nowMs + MILLISECONDS_PER_DAY]) {
    const sun = sunDay(dayMs, place);
    if (sun.kind !== 'rises') continue;
    const earliestMs = sun.sunriseMs;
    const latestMs = sun.sunsetMs - minutes * 60_000;
    if (latestMs >= Math.max(nowMs, earliestMs))
      return { earliestMs, latestMs };
  }
  return undefined;
}

/** Whether any of the walk is in the dark. */
export function walksInDark(light: WalkLight): boolean {
  return light.kind !== 'daylight' && light.kind !== 'midnight-sun';
}
