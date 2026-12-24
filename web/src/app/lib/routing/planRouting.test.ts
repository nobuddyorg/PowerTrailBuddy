import { describe, expect, it } from 'vitest';

import type { Geocache } from '../geocache/types';
import { findTrails } from '../trails/findTrails';
import { distanceMeters } from '../trails/geo';
import {
  DEGREES_PER_METER,
  eastwardChain,
  makeCache,
} from '../trails/trails.test-support';
import { DEFAULT_TRAIL_SETTINGS, type TrailSettings } from '../trails/types';
import { pairKey } from '../trails/walkingDistances';
import { BATCH_SIZE } from './coverPairs';
import { routingBatches } from './planRouting';
import { MAX_REQUESTS } from './requestPolicy';

function chain(prefix: string, count: number, latitude = 48): Geocache[] {
  return eastwardChain(
    { latitude, longitude: 11 },
    { count, spacingMeters: 100 },
  ).map((position, index) =>
    makeCache({
      code: `${prefix}${String(index).padStart(3, '0')}`,
      ...position,
    }),
  );
}

/** Every pair among the caches, as a router would answer them. */
function routedAll(
  caches: readonly Geocache[],
  meters = 120,
): Map<string, number> {
  return new Map(
    caches.flatMap((cache, index) =>
      caches.slice(index + 1).map((other) => [pairKey(cache, other), meters]),
    ),
  );
}

const nothingFound = new Set<string>();
const settings = {
  ...DEFAULT_TRAIL_SETTINGS,
  minCaches: 5,
  maxWalkKilometers: 100,
};

function codesOf(batches: readonly (readonly Geocache[])[]): string[][] {
  return batches.map((batch) => batch.map((cache) => cache.code));
}

/** The answers to everything the planner asks for at first. */
function answeredOnce(
  caches: readonly Geocache[],
  { settings }: { settings: TrailSettings },
): Map<string, number> {
  return new Map(
    routingBatches(caches, { settings, locallyFound: nothingFound }).flatMap(
      (batch) => [...routedAll(batch)],
    ),
  );
}

/** Every pair the planner asks for, answered one request at a time as useWalkingDistances does. */
function routeUntilDone(
  caches: readonly Geocache[],
  { settings }: { settings: TrailSettings },
): { routed: Map<string, number>; requests: number } {
  const routed = new Map<string, number>();
  for (let requests = 0; ; requests++) {
    const [batch] = routingBatches(caches, {
      settings,
      locallyFound: nothingFound,
      walkingDistances: routed,
    });
    if (batch === undefined) return { routed, requests };
    for (const [key, meters] of routedAll(batch)) routed.set(key, meters);
  }
}

describe('routingBatches', () => {
  it('asks for nothing without caches', () => {
    expect(
      routingBatches([], { settings, locallyFound: nothingFound }),
    ).toEqual([]);
  });

  it('asks for one batch for a group that fits', () => {
    const caches = chain('GCA', 12);
    const batches = routingBatches([...caches].reverse(), {
      settings,
      locallyFound: nothingFound,
    });
    expect(codesOf(batches).map((batch) => batch.sort())).toEqual(
      codesOf([caches]),
    );
  });

  it('puts several small groups into one request', () => {
    const caches = [40, 44, 48].flatMap((latitude) =>
      chain(`GC${latitude}X`, 12, latitude),
    );
    const batches = routingBatches(caches, {
      settings,
      locallyFound: nothingFound,
    });
    expect(codesOf(batches).map((batch) => batch.sort())).toEqual(
      codesOf([caches]),
    );
  });

  it('routes twenty small groups in few requests', () => {
    const caches = Array.from({ length: 20 }, (_, index) =>
      chain(`GC${index + 10}X`, 11, index),
    ).flat();
    // 220 caches fill at least 5 requests; one a group would be 20.
    expect(routeUntilDone(caches, { settings }).requests).toBeLessThanOrEqual(
      6,
    );
  });

  it('plans no more requests than a visit may send', () => {
    // 400 caches within one gap of each other: 79,800 links, and a request answers at most 1,225.
    const caches = Array.from({ length: 20 }, (_, index) =>
      chain(`GC${index + 10}X`, 20, 48 + index * 50 * DEGREES_PER_METER),
    ).flat();
    const batches = routingBatches(caches, {
      settings: { ...settings, maxGapMeters: 5000 },
      locallyFound: nothingFound,
    });
    expect(batches).toHaveLength(MAX_REQUESTS);
  });

  it('asks for the best trail first, whatever the codes', () => {
    const sparse = eastwardChain(
      { latitude: 47, longitude: 11 },
      { count: 40, spacingMeters: 250 },
    ).map((position, index) =>
      makeCache({ code: `GCA${index + 10}`, ...position }),
    );
    const dense = chain('GCZ', 40);
    const caches = [...sparse, ...dense];
    const [best] = findTrails(caches, { settings, locallyFound: nothingFound });
    expect(best.caches.map((cache) => cache.code).sort()).toEqual(
      codesOf([dense])[0],
    );
    const [first] = routingBatches(caches, {
      settings,
      locallyFound: nothingFound,
    });
    expect(codesOf([first.slice(0, 40)])[0].sort()).toEqual(
      codesOf([dense])[0],
    );
  });

  it('leaves out groups too small for a trail, and keeps one exactly minCaches big', () => {
    const lonely = chain('GCL', 4, 49);
    expect(
      routingBatches(lonely, { settings, locallyFound: nothingFound }),
    ).toEqual([]);
    const justBigEnough = chain('GCJ', settings.minCaches, 49);
    expect(
      routingBatches(justBigEnough, { settings, locallyFound: nothingFound }),
    ).toHaveLength(1);
  });

  it('holds every link of a long group in some request of at most BATCH_SIZE caches', () => {
    const caches = chain('GCW', 2 * BATCH_SIZE);
    const batches = routingBatches(caches, {
      settings,
      locallyFound: nothingFound,
    });
    for (const batch of batches)
      expect(batch.length).toBeLessThanOrEqual(BATCH_SIZE);
    const held = new Set(
      batches.flatMap((batch) => [...routedAll(batch).keys()]),
    );
    // Caches 100 m apart, linked under 300 m: each to the next two.
    for (const apart of [1, 2])
      caches
        .slice(apart)
        .forEach((cache, index) =>
          expect(held).toContain(pairKey(caches[index], cache)),
        );
    expect(batches.length).toBeLessThanOrEqual(3);
  });

  it('asks once for a group of exactly BATCH_SIZE caches', () => {
    const caches = chain('GCE', BATCH_SIZE);
    expect(
      routingBatches(caches, { settings, locallyFound: nothingFound }),
    ).toHaveLength(1);
  });

  it('leaves out a request once its pairs are all routed', () => {
    const caches = chain('GCK', 2 * BATCH_SIZE);
    const [first, ...rest] = routingBatches(caches, {
      settings,
      locallyFound: nothingFound,
    });
    const batches = routingBatches(caches, {
      settings,
      locallyFound: nothingFound,
      walkingDistances: routedAll(first),
    });
    expect(batches).toHaveLength(rest.length);
    expect(codesOf(batches)).not.toContainEqual(codesOf([first])[0]);
  });

  it('asks for one missing pair close enough to link, with the rest of the group around it', () => {
    const caches = chain('GCM', 8);
    const routed = routedAll(caches);
    routed.delete(pairKey(caches[2], caches[4]));
    const batches = routingBatches(caches, {
      settings,
      locallyFound: nothingFound,
      walkingDistances: routed,
    });
    expect(codesOf(batches).map((batch) => batch.slice(0, 2).sort())).toEqual([
      ['GCM002', 'GCM004'],
    ]);
    expect(codesOf(batches)[0].sort()).toEqual(codesOf([caches])[0]);
  });

  it('asks for no missing pair too far apart to link, a gap exactly the largest included', () => {
    const caches = chain('GCF', 8);
    const routed = routedAll(caches);
    routed.delete(pairKey(caches[0], caches[3]));
    routed.delete(pairKey(caches[1], caches[6]));
    expect(
      routingBatches(caches, {
        settings: {
          ...settings,
          maxGapMeters: distanceMeters(caches[0], caches[3]),
        },
        locallyFound: nothingFound,
        walkingDistances: routed,
      }),
    ).toEqual([]);
  });

  it('asks for a way back alone, then fills up with the caches nearest to its ends', () => {
    const caches = chain('GCW', 2 * BATCH_SIZE);
    const routed = routedAll(caches);
    routed.delete(pairKey(caches[0], caches[2 * BATCH_SIZE - 1]));
    const batches = codesOf(
      routingBatches(caches, {
        settings,
        locallyFound: nothingFound,
        walkingDistances: routed,
      }),
    );
    expect(batches.map((batch) => batch.slice(0, 2).sort())).toEqual([
      ['GCW000', 'GCW099'],
    ]);
    const codes = codesOf([caches])[0];
    expect(batches[0].sort()).toEqual([
      ...codes.slice(0, BATCH_SIZE / 2),
      ...codes.slice(-BATCH_SIZE / 2),
    ]);
  });

  it('never fills up with a cache of a group too small for a trail', () => {
    const caches = chain('GCW', 8);
    const routed = routedAll(caches);
    routed.delete(pairKey(caches[0], caches[7]));
    const nearby = chain('GCX', 4, 48 + 400 * DEGREES_PER_METER);
    const batches = routingBatches([...caches, ...nearby], {
      settings,
      locallyFound: nothingFound,
      walkingDistances: routed,
    });
    expect(codesOf(batches).map((batch) => batch.sort())).toEqual(
      codesOf([caches]),
    );
  });

  it('asks nothing again when a cache of a routed trail is marked found', () => {
    const caches = chain('GCN', 3 * BATCH_SIZE);
    const { routed } = routeUntilDone(caches, { settings });
    expect(
      routingBatches(caches, {
        settings,
        locallyFound: new Set([caches[BATCH_SIZE].code]),
        walkingDistances: routed,
      }),
    ).toEqual([]);
  });

  it('asks once more for a cache added to a routed trail', () => {
    const caches = chain('GCI', 3 * BATCH_SIZE);
    const { routed } = routeUntilDone(caches, { settings });
    const added = makeCache({
      code: 'GCI999',
      latitude: caches[5].latitude + 30 * DEGREES_PER_METER,
      longitude: caches[5].longitude,
    });
    const batches = routingBatches([...caches, added], {
      settings,
      locallyFound: nothingFound,
      walkingDistances: routed,
    });
    expect(batches).toHaveLength(1);
    expect(codesOf(batches)[0]).toContain('GCI999');
  });

  it('asks for a missing link before any way back', () => {
    const caches = chain('GCL', 2 * BATCH_SIZE);
    const routed = routedAll(caches);
    routed.delete(pairKey(caches[0], caches[2 * BATCH_SIZE - 1]));
    routed.delete(pairKey(caches[30], caches[31]));
    const [batch, ...rest] = codesOf(
      routingBatches(caches, {
        settings,
        locallyFound: nothingFound,
        walkingDistances: routed,
      }),
    );
    expect(rest).toEqual([]);
    expect(batch.slice(0, 2).sort()).toEqual(['GCL030', 'GCL031']);
    expect(batch).not.toContain('GCL099');
  });

  it('then asks for the way back of a trail longer than one request', () => {
    const caches = chain('GCB', BATCH_SIZE + 20);
    const batches = routingBatches(caches, {
      settings,
      locallyFound: nothingFound,
      walkingDistances: answeredOnce(caches, { settings }),
    });
    expect(batches).toHaveLength(1);
    expect(codesOf(batches)[0].slice(0, 2).sort()).toEqual([
      'GCB000',
      'GCB069',
    ]);
  });

  it('asks for no pair exactly maxGapMeters apart, as it never links', () => {
    const west = chain('GCW', settings.minCaches);
    const east = eastwardChain(
      { latitude: 48, longitude: west[west.length - 1].longitude + 0.003 },
      { count: settings.minCaches, spacingMeters: 100 },
    ).map((position, index) => makeCache({ code: `GCZ${index}`, ...position }));
    const apart = {
      ...settings,
      maxGapMeters: distanceMeters(west[west.length - 1], east[0]),
    };
    const caches = [...west, ...east];
    const routed = routedAll(caches);
    routed.delete(pairKey(west[west.length - 1], east[0]));
    expect(
      routingBatches(caches, {
        settings: apart,
        locallyFound: nothingFound,
        walkingDistances: routed,
      }),
    ).toEqual([]);
  });

  it('then asks for a round trip leg too long to be a link, even where it is not the way back', () => {
    // Out along one row, north at its end and back along another 400 m north: too far to link, near enough to close the loop.
    const out = chain('GCU', BATCH_SIZE / 2 + 10);
    const caches = [
      ...out,
      ...[100, 200, 300].map((north) =>
        makeCache({
          code: `GCC${north}`,
          latitude: 48 + north * DEGREES_PER_METER,
          longitude: out[out.length - 1].longitude,
        }),
      ),
      ...chain('GCV', BATCH_SIZE / 2 + 10, 48 + 400 * DEGREES_PER_METER),
    ];
    const loops = { ...settings, loopsOnly: true };
    // Every link is routed, and nothing further apart is.
    const routed = new Map(
      caches.flatMap((cache, index) =>
        caches
          .slice(index + 1)
          .map((other): [string, number] => [
            pairKey(cache, other),
            distanceMeters(cache, other) * 1.2,
          ])
          .filter(([, meters]) => meters < settings.maxGapMeters * 1.2),
      ),
    );
    const batches = routingBatches(caches, {
      settings: loops,
      locallyFound: nothingFound,
      walkingDistances: routed,
    });
    expect([[['GCU000', 'GCV000']], [['GCU034', 'GCV034']]]).toContainEqual(
      codesOf(batches).map((batch) => batch.slice(0, 2).sort()),
    );
  });

  it('asks for a group of exactly minCaches', () => {
    const caches = chain('GCM', settings.minCaches);
    const batches = routingBatches(caches, {
      settings,
      locallyFound: nothingFound,
    });
    expect(codesOf(batches).map((batch) => batch.sort())).toEqual([
      codesOf([caches])[0],
    ]);
  });

  it('asks for nothing once every gap, leg and way back is routed', () => {
    const caches = chain('GCD', BATCH_SIZE + 20);
    const routed = routedAll(caches);
    expect(
      routingBatches(caches, {
        settings,
        locallyFound: nothingFound,
        walkingDistances: routed,
      }),
    ).toEqual([]);
  });

  it('packs many ways back into requests of BATCH_SIZE caches', () => {
    // More trails than one request holds ways back for, each longer than a request.
    const caches = Array.from({ length: BATCH_SIZE / 2 + 1 }, (_, index) =>
      chain(
        `GC${index.toString(36).toUpperCase()}X`,
        BATCH_SIZE + 5,
        40 + index,
      ),
    ).flat();
    const batches = routingBatches(caches, {
      settings,
      locallyFound: nothingFound,
      walkingDistances: answeredOnce(caches, { settings }),
    });
    expect(batches.map((batch) => batch.length)).toEqual([BATCH_SIZE, 2]);
    for (const code of codesOf(batches).flat())
      expect(code).toMatch(/(000|054)$/);
  }, 30_000);
});
