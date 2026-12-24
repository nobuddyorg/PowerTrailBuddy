import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { distanceMeters } from '../trails/geo';
import { makeCache, pointsNear } from '../trails/trails.test-support';
import { pairKey } from '../trails/walkingDistances';
import { parseTable, ROUTER_ORIGIN, tableUrl } from './osrmTable';

const a = makeCache({ code: 'GCRA', latitude: 48.1, longitude: 11.5 });
const b = makeCache({ code: 'GCRB', latitude: 48.1012345678, longitude: 11.5 });
const c = makeCache({ code: 'GCRC', latitude: -33.9, longitude: -70.6 });

describe('tableUrl', () => {
  it('asks the foot router for distances among the caches, longitude first, six decimals', () => {
    expect(tableUrl([a, b, c])).toBe(
      `${ROUTER_ORIGIN}/routed-foot/table/v1/foot/` +
        '11.500000,48.100000;11.500000,48.101235;-70.600000,-33.900000' +
        '?annotations=distance&generate_hints=false',
    );
  });

  it('goes to the FOSSGIS routing server', () => {
    expect(ROUTER_ORIGIN).toBe('https://routing.openstreetmap.de');
  });
});

/** Every cache right on the path. */
const onPath = (size: number) =>
  Array.from({ length: size }, () => ({ distance: 0 }));

describe('parseTable', () => {
  it('reads every pair once, in meters', () => {
    const body = {
      code: 'Ok',
      distances: [
        [0, 140.5, 900],
        [140.5, 0, 800],
        [900, 800, 0],
      ],
      sources: onPath(3),
    };
    expect(parseTable([a, b, c], body)).toEqual([
      [pairKey(a, b), 140.5],
      [pairKey(a, c), 900],
      [pairKey(b, c), 800],
    ]);
  });

  it('takes the longer way where there and back differ', () => {
    const body = {
      code: 'Ok',
      distances: [
        [0, 100],
        [130, 0],
      ],
      sources: onPath(2),
    };
    expect(parseTable([a, b], body)).toEqual([[pairKey(a, b), 130]]);
    const reversed = {
      code: 'Ok',
      distances: [
        [0, 130],
        [100, 0],
      ],
      sources: onPath(2),
    };
    expect(parseTable([a, b], reversed)).toEqual([[pairKey(a, b), 130]]);
  });

  it('makes a pair with no route either way round infinitely far', () => {
    expect(
      parseTable([a, b], {
        code: 'Ok',
        distances: [
          [0, null],
          [50, 0],
        ],
        sources: onPath(2),
      }),
    ).toEqual([[pairKey(a, b), Infinity]]);
    expect(
      parseTable([a, b], {
        code: 'Ok',
        distances: [
          [0, 50],
          [null, 0],
        ],
        sources: onPath(2),
      }),
    ).toEqual([[pairKey(a, b), Infinity]]);
  });

  it('refuses an error answer, naming its code', () => {
    expect(() => parseTable([a, b], { code: 'TooBig' })).toThrow(
      'Routing failed: TooBig',
    );
    expect(() => parseTable([a, b], 'Bad Gateway')).toThrow(
      'Routing failed: no answer',
    );
    expect(() => parseTable([a, b], null)).toThrow('Routing failed: no answer');
    expect(() => parseTable([a, b], [])).toThrow('Routing failed: no answer');
  });

  it('adds the way from both caches to the path', () => {
    const body = {
      code: 'Ok',
      distances: [
        [0, 150],
        [150, 0],
      ],
      sources: [{ distance: 40 }, { distance: 25 }],
    };
    expect(parseTable([a, b], body)).toEqual([[pairKey(a, b), 215]]);
  });

  it('adds no more than the straight line where the path is further off', () => {
    const body = {
      code: 'Ok',
      distances: [
        [0, 10],
        [10, 0],
      ],
      sources: [{ distance: 300 }, { distance: 200 }],
    };
    expect(parseTable([a, b], body)).toEqual([
      [pairKey(a, b), 10 + distanceMeters(a, b)],
    ]);
  });

  it('never makes a walk shorter than the straight line, wherever the caches meet the path', () => {
    const fourPoints = pointsNear({
      minLength: 4,
      maxLength: 4,
      spanMeters: 1000,
    });
    fc.assert(
      fc.property(
        fourPoints,
        fc.double({ min: 1, max: 3, noNaN: true }),
        ([fromAt, toAt, fromPath, toPath], detour) => {
          const from = makeCache({ code: 'GCRA', ...fromAt });
          const to = makeCache({ code: 'GCRB', ...toAt });
          const along = distanceMeters(fromPath, toPath) * detour;
          const [[, meters]] = parseTable([from, to], {
            code: 'Ok',
            distances: [
              [0, along],
              [along, 0],
            ],
            sources: [
              { distance: distanceMeters(from, fromPath) },
              { distance: distanceMeters(to, toPath) },
            ],
          });
          expect(meters).toBeGreaterThanOrEqual(
            distanceMeters(from, to) - 1e-3,
          );
        },
      ),
    );
  });

  it('refuses a table that does not fit the caches', () => {
    const fits = [
      [0, 1],
      [1, 0],
    ];
    const sources = onPath(2);
    expect(
      parseTable([a, b], { code: 'Ok', distances: fits, sources }),
    ).toHaveLength(1);
    for (const distances of [
      undefined,
      [[0, 1]],
      [[0, 1], [1]],
      [[0, 1], 'x'],
      [
        [0, '1'],
        [1, 0],
      ],
      [
        [0, Infinity],
        [1, 0],
      ],
      [
        [0, -3],
        [1, 0],
      ],
    ])
      expect(() =>
        parseTable([a, b], { code: 'Ok', distances, sources }),
      ).toThrow('Routing answer without a distance table');
    for (const badSources of [
      undefined,
      onPath(1),
      onPath(3),
      [{ distance: 0 }, {}],
      [{ distance: 0 }, null],
      [{ distance: 0 }, { distance: -1 }],
      [{ distance: 0 }, { distance: '4' }],
    ])
      expect(() =>
        parseTable([a, b], {
          code: 'Ok',
          distances: fits,
          sources: badSources,
        }),
      ).toThrow('Routing answer without a distance table');
  });
});
