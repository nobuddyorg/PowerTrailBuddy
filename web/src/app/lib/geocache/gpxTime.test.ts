import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';

import { gpxTime } from './gpxTime';

const NOON = Date.UTC(2001, 1, 3, 12);

describe('gpxTime', () => {
  const readable: [string, number][] = [
    ['2001-02-03T12:00:00Z', NOON],
    ['2001-02-03T12:00:00', NOON],
    ['2001-02-03T12:00:00.5286942Z', NOON],
    ['2001-02-03T12:00:00.5286942', NOON],
    ['2001-02-03T12:00:00.5Z', NOON],
    ['2001-02-03T14:00:00+02:00', NOON],
    ['2001-02-03T04:30:00.5286942-07:30', NOON],
  ];
  for (const [text, expected] of readable) {
    it(`reads ${text}`, () => {
      expect(gpxTime(text)).toBe(expected);
    });
  }

  for (const text of [
    '',
    'yesterday',
    '2001-02-03',
    'x2001-02-03T12:00:00Z',
    '2001-02-03T12:00:00Zx',
    '2001-02-03T12:00:00.Z',
    '2001-02-03T12:00Z',
    '2001-13-03T12:00:00Z',
    '0000-00-00T00:00:00',
  ]) {
    it(`reads ${JSON.stringify(text)} as no time`, () => {
      expect(gpxTime(text)).toBeNaN();
    });
  }

  // Where the tests run in UTC, leaving the zone to the engine would give the same result.
  it('asks for UTC when the text gives no zone', () => {
    const parse = vi.spyOn(Date, 'parse');
    gpxTime('2001-02-03T12:00:00');
    expect(parse).toHaveBeenCalledWith('2001-02-03T12:00:00Z');
    parse.mockRestore();
  });

  it('gives back every moment written in ISO form, to the second', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: Date.UTC(2099, 0) / 1000 }),
        (seconds) => {
          const iso = new Date(seconds * 1000).toISOString();
          expect(gpxTime(iso)).toBe(seconds * 1000);
        },
      ),
    );
  });
});
