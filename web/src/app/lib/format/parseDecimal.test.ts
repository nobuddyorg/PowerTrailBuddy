import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { parseDecimal, parseWhole } from './parseDecimal';

describe('parseDecimal', () => {
  it.each([
    ['3', 3],
    ['1.5', 1.5],
    ['1,5', 1.5],
    [' 12 ', 12],
    ['0', 0],
    ['007', 7],
    ['2000', 2000],
  ])('reads "%s" as %s', (text, expected) => {
    expect(parseDecimal(text)).toBe(expected);
  });

  it.each([
    [''],
    ['   '],
    ['abc'],
    ['1.5.2'],
    ['1,5,2'],
    ['1.'],
    ['.5'],
    ['-1'],
    ['+1'],
    ['1e3'],
    ['1 000'],
    ['Infinity'],
    ['0x10'],
  ])('refuses "%s"', (text) => {
    expect(parseDecimal(text)).toBeNaN();
  });

  it('reads back what a German or English number format writes', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 99_999 }),
        fc.constantFrom('de', 'en'),
        (tenths, locale) => {
          const value = tenths / 10;
          const written = new Intl.NumberFormat(locale, {
            useGrouping: false,
            maximumFractionDigits: 1,
          }).format(value);
          expect(parseDecimal(written)).toBe(value);
        },
      ),
    );
  });
});

describe('parseWhole', () => {
  it.each([
    ['10.000', 10_000],
    ['10,000', 10_000],
    [' 2.000 ', 2000],
    ['999.999', 999_999],
    ['1.000.000', 1_000_000],
    ['300', 300],
    ['2000', 2000],
  ])('reads "%s" as %s', (text, expected) => {
    expect(parseWhole(text)).toBe(expected);
  });

  it.each([
    ['0.500', 0.5],
    ['300.5', 300.5],
    ['1,50', 1.5],
    ['1.0005', 1.0005],
    ['1234.500', 1234.5],
  ])('leaves "%s", no grouped number, the decimal %s', (text, expected) => {
    expect(parseWhole(text)).toBe(expected);
  });

  it.each([[''], ['1.00.000'], ['1.000.00'], ['-1.000']])(
    'refuses "%s"',
    (text) => {
      expect(parseWhole(text)).toBeNaN();
    },
  );

  it('reads back a whole number as a German or English number format groups it', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 99_999 }),
        fc.constantFrom('de', 'en'),
        (value, locale) => {
          const written = new Intl.NumberFormat(locale).format(value);
          expect(parseWhole(written)).toBe(value);
        },
      ),
    );
  });
});
