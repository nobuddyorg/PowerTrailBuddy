// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import {
  buildGpx,
  parkingWaypoint,
  type GpxFlavour,
  type WaypointSpec,
} from './gpx.test-support';
import { parseGpx } from './parseGpx';
import type { Geocache } from './types';

const BENCH = {
  name: 'Synthetic Bench',
  type: 'Traditional Cache',
  difficulty: 1.5,
  terrain: 2,
};

function bench(cache: WaypointSpec['cache'] = {}): WaypointSpec {
  return {
    code: 'GC0TEST1',
    lat: 52.1,
    lon: 13.6,
    sym: 'Geocache',
    cache: { ...BENCH, ...cache },
  };
}

function onlyCache(spec: WaypointSpec): Geocache | undefined {
  return parseGpx(buildGpx([spec])).caches[0];
}

const AT_PARKING = { latitude: 52.101, longitude: 13.6 };

describe('parseGpx: owner and hint', () => {
  it('reads the owner and the hint, trimmed', () => {
    const cache = onlyCache(
      bench({
        placedBy: '  Synthetic Owner ',
        hint: '\n Magnetic, under the rail \n',
      }),
    );
    expect([cache?.placedBy, cache?.hint]).toEqual([
      'Synthetic Owner',
      'Magnetic, under the rail',
    ]);
  });

  it('reads a missing owner and hint as empty', () => {
    const cache = onlyCache(bench());
    expect([cache?.placedBy, cache?.hint]).toEqual(['', '']);
  });

  it('keeps line breaks and markup inside a hint as text', () => {
    const hint = 'Line one\nLine <b>two</b> & more';
    expect(onlyCache(bench({ hint }))?.hint).toBe(hint);
  });
});

describe('parseGpx: recent logs', () => {
  it('reads the logs newest first, mapped to their kind', () => {
    const logs = [
      { type: 'Write note', date: '2001-01-01T10:00:00Z' },
      { type: "Didn't find it", date: '2001-03-01T10:00:00Z' },
      { type: 'Needs Maintenance', date: '2001-02-01T10:00:00Z' },
    ];
    expect(onlyCache(bench({ logs }))?.recentLogs).toEqual([
      { type: 'dnf', date: '2001-03-01' },
      { type: 'maintenance', date: '2001-02-01' },
      { type: 'note', date: '2001-01-01' },
    ]);
  });

  it('reads no logs as an empty list', () => {
    expect(onlyCache(bench())?.recentLogs).toEqual([]);
    expect(onlyCache(bench({ logs: [] }))?.recentLogs).toEqual([]);
  });

  it('drops a log without a date and reads one without a type as other', () => {
    const logs = [{ type: 'Found it' }, { date: '2001-01-01' }];
    expect(onlyCache(bench({ logs }))?.recentLogs).toEqual([
      { type: 'other', date: '2001-01-01' },
    ]);
  });

  it('reads only logs inside the logs element of the cache', () => {
    const xml = buildGpx([bench()]).replace(
      '</groundspeak:cache>',
      '<groundspeak:log><groundspeak:date>2001-01-01</groundspeak:date>' +
        '<groundspeak:type>Found it</groundspeak:type></groundspeak:log>' +
        '<groundspeak:logs><groundspeak:entry><groundspeak:date>2001-01-02</groundspeak:date>' +
        '</groundspeak:entry></groundspeak:logs></groundspeak:cache>',
    );
    expect(parseGpx(xml).caches[0]?.recentLogs).toEqual([]);
  });

  it('reads the logs of every logs element', () => {
    const xml = buildGpx([
      bench({ logs: [{ type: 'Found it', date: '2001-01-01' }] }),
    ]).replace(
      '</groundspeak:cache>',
      '<groundspeak:logs><groundspeak:log><groundspeak:date>2001-01-02</groundspeak:date>' +
        '<groundspeak:type>Write note</groundspeak:type></groundspeak:log></groundspeak:logs></groundspeak:cache>',
    );
    expect(parseGpx(xml).caches[0]?.recentLogs).toEqual([
      { type: 'note', date: '2001-01-02' },
      { type: 'found', date: '2001-01-01' },
    ]);
  });
});

describe('parseGpx: the maintenance flag of a listing', () => {
  const MAINTENANCE = { id: '42', inc: '1' };
  const cases: [
    string,
    NonNullable<WaypointSpec['cache']>,
    true | undefined,
  ][] = [
    ['the attribute', { attributes: [MAINTENANCE] }, true],
    ['it behind another', { attributes: [{ id: '8' }, MAINTENANCE] }, true],
    ['a padded id', { attributes: [{ id: ' 42 ', inc: ' 1 ' }] }, true],
    ['no inc', { attributes: [{ id: '42' }] }, true],
    ['inc 0', { attributes: [{ id: '42', inc: ' 0 ' }] }, undefined],
    ['another id', { attributes: [{ id: '142', inc: '1' }] }, undefined],
    ['no id', { attributes: [{ inc: '1' }] }, undefined],
    ['no attributes', { attributes: [] }, undefined],
  ];
  for (const [label, cache, expected] of cases) {
    it(`reads a listing with ${label} as ${expected ? 'flagged' : 'not flagged'}`, () => {
      expect(onlyCache(bench(cache))?.needsMaintenance).toBe(expected);
    });
  }

  it('leaves the field out of a listing without the flag', () => {
    expect(onlyCache(bench())).not.toHaveProperty('needsMaintenance');
  });

  it('reads only attributes inside the attributes element of the cache', () => {
    const attribute = '<groundspeak:attribute id="42" inc="1"/>';
    const xml = buildGpx([bench()]).replace(
      '</groundspeak:cache>',
      `${attribute}<groundspeak:logs>${attribute}</groundspeak:logs>` +
        '<groundspeak:attributes><groundspeak:name id="42" inc="1"/></groundspeak:attributes></groundspeak:cache>',
    );
    expect(parseGpx(xml).caches[0]).not.toHaveProperty('needsMaintenance');
  });
});

describe('parseGpx: when the document was written', () => {
  const TIME = '<time> 2001-02-03T12:00:00.1234567Z\n</time>';
  const metadata = (content: string) => `<metadata>${content}</metadata>`;
  const written = Date.UTC(2001, 1, 3, 12);
  const cases: [string, string, number][] = [
    ['the time of a GPX 1.0 root', TIME, written],
    ['the time of GPX 1.1 metadata', metadata(TIME), written],
    [
      'the time of the root before that of its metadata',
      metadata('<time>1999-01-01T00:00:00Z</time>') + TIME,
      written,
    ],
    [
      'no time for metadata without one',
      metadata('<name>x</name>'),
      Number.NaN,
    ],
    ['no time for a document without one', '', Number.NaN],
    [
      'no time inside another element',
      `<extensions>${TIME}</extensions>`,
      Number.NaN,
    ],
  ];
  for (const [label, content, expected] of cases) {
    it(`reads ${label}`, () => {
      const xml = buildGpx([bench()]).replace('<bounds', `${content}<bounds`);
      expect(parseGpx(xml).writtenAt).toBe(expected);
    });
  }
});

describe('parseGpx: parking areas', () => {
  const flavours: GpxFlavour[] = [
    'pocket-query',
    'pocket-query-legacy',
    'gsak',
    'opencaching',
  ];
  for (const flavour of flavours) {
    it(`gives a cache its parking area from the same ${flavour} document`, () => {
      const parsed = parseGpx(
        buildGpx([parkingWaypoint('GC0TEST1', AT_PARKING), bench()], flavour),
      );
      expect(parsed.caches[0]?.parking).toEqual(AT_PARKING);
      expect(parsed.parkingAreas).toEqual([
        { name: 'PK0TEST1', ...AT_PARKING },
      ]);
      expect(parsed.skippedWaypoints).toBe(1);
    });
  }

  const kinds: [string, Partial<WaypointSpec>, boolean][] = [
    ['by its symbol alone', { sym: 'Parking Area', type: 'Waypoint' }, true],
    ['by its type alone', { sym: 'Flag', type: 'Waypoint|Parking Area' }, true],
    [
      'not a stage',
      {
        sym: 'Stages of a Multicache',
        type: 'Waypoint|Stages of a Multicache',
      },
      false,
    ],
    [
      'not a reference point',
      { sym: 'Reference Point', type: 'Waypoint|Reference Point' },
      false,
    ],
  ];
  for (const [label, spec, isParking] of kinds) {
    it(`recognises a parking area ${label}`, () => {
      const waypoint = { ...parkingWaypoint('GC0TEST1', AT_PARKING), ...spec };
      const parsed = parseGpx(buildGpx([bench(), waypoint]));
      expect(parsed.parkingAreas.length).toBe(isParking ? 1 : 0);
      expect(parsed.caches[0]?.parking).toEqual(
        isParking ? AT_PARKING : undefined,
      );
    });
  }

  it('upper-cases and trims the parking area name', () => {
    const waypoint = {
      ...parkingWaypoint('GC0TEST1', AT_PARKING),
      code: ' pk0test1 ',
    };
    expect(parseGpx(buildGpx([waypoint])).parkingAreas).toEqual([
      { name: 'PK0TEST1', ...AT_PARKING },
    ]);
  });

  const unusable: [string, Partial<WaypointSpec>][] = [
    ['latitude', { lat: '95' }],
    ['longitude', { lon: 'east' }],
  ];
  for (const [label, spec] of unusable) {
    it(`skips a parking area with an unusable ${label}`, () => {
      const waypoint = { ...parkingWaypoint('GC0TEST1', AT_PARKING), ...spec };
      const parsed = parseGpx(buildGpx([bench(), waypoint]));
      expect(parsed.parkingAreas).toEqual([]);
      expect(parsed.caches[0]?.parking).toBeUndefined();
    });
  }

  const placeholders: [string, string][] = [
    ['0', '0'],
    ['0.0', '0.0'],
  ];
  for (const [lat, lon] of placeholders) {
    it(`takes ${lat}/${lon} for unknown coordinates, and keeps the other parking area`, () => {
      const real = parkingWaypoint('GC0TEST1', { latitude: 60, longitude: 13 });
      const unknown = { ...real, lat, lon };
      const gulf = { ...bench(), lat: '0.1', lon: '0.1' };
      const parsed = parseGpx(buildGpx([gulf, unknown, real]));
      expect(parsed.parkingAreas).toHaveLength(1);
      expect(parsed.caches[0]?.parking).toEqual({
        latitude: 60,
        longitude: 13,
      });
    });
  }

  for (const at of [
    { latitude: 0, longitude: 9 },
    { latitude: 9, longitude: 0 },
  ]) {
    it(`keeps a parking area at ${at.latitude}/${at.longitude}`, () => {
      const waypoint = parkingWaypoint('GC0TEST1', at);
      expect(parseGpx(buildGpx([waypoint])).parkingAreas).toEqual([
        { name: 'PK0TEST1', ...at },
      ]);
    });
  }

  const owners: [string, GpxFlavour, string, string | undefined][] = [
    ['OC0TEST-1', 'opencaching', 'OC0TEST', 'OC0TEST'],
    ['P1', 'gsak', ' oc0test\n', 'OC0TEST'],
    ['PK0TEST', 'gsak', ' ', undefined],
  ];
  for (const [code, flavour, parent, expected] of owners) {
    it(`reads the cache a ${flavour} parking area ${code} belongs to from ${JSON.stringify(parent)}`, () => {
      const waypoint = { ...parkingWaypoint('', AT_PARKING), code, parent };
      const parsed = parseGpx(
        buildGpx([{ ...bench(), code: 'OC0TEST' }, waypoint], flavour),
      );
      expect(parsed.parkingAreas).toStrictEqual([
        { name: code, ...AT_PARKING, ...(expected && { parent: expected }) },
      ]);
      expect(parsed.caches[0]?.parking).toEqual(AT_PARKING);
    });
  }

  it('never takes a cache for a parking area, whatever its symbol', () => {
    const parsed = parseGpx(
      buildGpx([{ ...bench(), sym: 'Parking Area', code: 'PK0TEST1' }]),
    );
    expect(parsed.parkingAreas).toEqual([]);
    expect(parsed.caches.map((cache) => cache.code)).toEqual(['PK0TEST1']);
  });

  it('counts a parking area with an unusable cache element as skipped, not parking', () => {
    const waypoint: WaypointSpec = {
      ...parkingWaypoint('GC0TEST1', AT_PARKING),
      cache: { difficulty: 'easy' },
    };
    expect(parseGpx(buildGpx([waypoint]))).toEqual({
      caches: [],
      skippedWaypoints: 1,
      unreadableCaches: 1,
      parkingAreas: [],
      writtenAt: Number.NaN,
    });
  });
});
