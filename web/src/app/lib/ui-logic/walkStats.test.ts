import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { Geocache } from '../geocache/types';
import { distanceMeters } from '../trails/geo';
import { scoreTrail } from '../trails/scoreTrail';
import { makeCache, pointsNear } from '../trails/trails.test-support';
import { DEFAULT_TRAIL_SETTINGS } from '../trails/types';
import {
  legMetersFor,
  NO_WALKING_DISTANCES,
  pairKey,
} from '../trails/walkingDistances';
import type { WalkState } from '../walk/walk';
import {
  isStaleFix,
  paceKnown,
  remainingWalkMinutes,
  visitEntries,
} from './walkStats';

const A = makeCache({ code: 'GCSA', latitude: 47.5, longitude: 9.5 });
const B = makeCache({ code: 'GCSB', latitude: 47.5, longitude: 9.51 });
const C = makeCache({ code: 'GCSC', latitude: 47.51, longitude: 9.51 });
const SETTINGS = { detourFactor: 1.5, walkingSpeedKmh: 3, minutesPerCache: 4 };

const minutesFor = (walkMeters: number) => (walkMeters / 1000 / 3) * 60;

const remainingWith = (
  distances: [Geocache, Geocache, number][],
  route: Partial<Parameters<typeof remainingWalkMinutes>[0]> = {},
) =>
  remainingWalkMinutes({
    remaining: [B, C],
    returnTo: A,
    legMeters: legMetersFor(
      new Map(
        distances.map(([from, to, meters]) => [pairKey(from, to), meters]),
      ),
      SETTINGS.detourFactor,
    ),
    settings: SETTINGS,
    ...route,
  });

describe('remainingWalkMinutes', () => {
  it('walks from the user through each remaining cache back to the start, and searches each', () => {
    const meters =
      distanceMeters(A, B) + distanceMeters(B, C) + distanceMeters(C, A);
    expect(remainingWith([], { position: A })).toBeCloseTo(
      minutesFor(meters * 1.5) + 2 * 4,
      9,
    );
  });

  it('starts at the next cache while the position is unknown', () => {
    const meters = distanceMeters(B, C) + distanceMeters(C, A);
    expect(remainingWith([])).toBeCloseTo(minutesFor(meters * 1.5) + 8, 9);
  });

  it('is nothing once no cache is left', () => {
    expect(remainingWith([], { position: B, remaining: [] })).toBe(0);
  });

  it('is only the search time for the last cache when standing on it at the start', () => {
    expect(
      remainingWith([], { position: A, remaining: [A], returnTo: A }),
    ).toBe(4);
  });

  it('counts a routed leg as routed, the way back too, and estimates the others', () => {
    const meters = distanceMeters(A, B) * 1.5 + 900;
    expect(
      remainingWith([[B, C, 900]], { position: A, returnTo: C }),
    ).toBeCloseTo(minutesFor(meters) + 8, 9);
    expect(
      remainingWith([
        [B, C, 900],
        [A, C, 5000],
      ]),
    ).toBeCloseTo(minutesFor(5900) + 8, 9);
  });

  it('never routes the way from the user to the next cache', () => {
    expect(
      remainingWith([[A, B, 5000]], {
        position: A,
        remaining: [B],
        returnTo: B,
      }),
    ).toBeCloseTo(minutesFor(distanceMeters(A, B) * 1.5) + 4, 9);
  });

  it('estimates a leg with no path, which a skip can leave, rather than never arriving', () => {
    expect(
      remainingWith([
        [B, C, Infinity],
        [A, C, 5000],
      ]),
    ).toBeCloseTo(minutesFor(distanceMeters(B, C) * 1.5 + 5000) + 8, 9);
  });

  it("is the trail's own time at its first cache with nothing done, routed or not", () => {
    const settings = DEFAULT_TRAIL_SETTINGS;
    const trailCaches = pointsNear({
      minLength: 2,
      maxLength: 8,
      spanMeters: 1000,
    }).map((points) =>
      points.map((point, index) =>
        makeCache({ ...point, code: `GCS${index}` }),
      ),
    );
    fc.assert(
      fc.property(
        trailCaches,
        fc.array(fc.option(fc.integer({ min: 0, max: 9000 })), {
          minLength: 8,
          maxLength: 8,
        }),
        (caches, routed) => {
          const distances = new Map(
            caches.flatMap((cache, index) => {
              const next = caches[(index + 1) % caches.length];
              const meters = routed[index];
              return meters === null ? [] : [[pairKey(cache, next), meters]];
            }),
          );
          for (const known of [NO_WALKING_DISTANCES, distances]) {
            const legMeters = legMetersFor(known, settings.detourFactor);
            expect(
              remainingWalkMinutes({
                position: caches[0],
                remaining: caches,
                returnTo: caches[0],
                legMeters,
                settings,
              }),
            ).toBeCloseTo(
              scoreTrail(caches, { settings, legMeters }).durationMinutes,
              6,
            );
          }
        },
      ),
    );
  });
});

describe('visitEntries', () => {
  const walk: WalkState = {
    trailId: 'T',
    codes: ['GCSU1', 'GCSU2', 'GCSU3', 'GCSU4'],
    startedAt: '2026-05-01T08:00:00Z',
    outcomes: {
      GCSU3: { outcome: 'dnf', at: '2026-05-01T08:30:00Z' },
      GCSU1: { outcome: 'found', at: '2026-05-01T08:10:00Z' },
      GCSU2: { outcome: 'skipped', at: '2026-05-01T08:20:00Z' },
    },
    history: ['GCSU1', 'GCSU2', 'GCSU3'],
  };

  it('lists finds and DNFs in walking order with their times, without skips or open caches', () => {
    expect(visitEntries(walk)).toEqual([
      { code: 'GCSU1', outcome: 'found', at: '2026-05-01T08:10:00Z' },
      { code: 'GCSU3', outcome: 'dnf', at: '2026-05-01T08:30:00Z' },
    ]);
  });
});

describe('paceKnown', () => {
  it('waits ten minutes before a rate means anything', () => {
    expect(paceKnown({ elapsedMinutes: 9.99 })).toBe(false);
    expect(paceKnown({ elapsedMinutes: 10 })).toBe(true);
  });
});

describe('isStaleFix', () => {
  const fixedAt = Date.parse('2026-05-01T08:00:00Z');

  it('calls a fix old from a minute on', () => {
    expect(isStaleFix({ fixedAt, now: fixedAt + 59_999 })).toBe(false);
    expect(isStaleFix({ fixedAt, now: fixedAt + 60_000 })).toBe(true);
  });

  it('calls a fix newer than the last clock tick fresh', () => {
    expect(isStaleFix({ fixedAt, now: fixedAt - 60_000 })).toBe(false);
  });
});
