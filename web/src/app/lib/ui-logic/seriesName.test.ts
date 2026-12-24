import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { seriesName } from './seriesName';
import { makeCache } from './ui.test-support';

const seriesOf = (...names: string[]) =>
  seriesName(names.map((name) => makeCache({ name })));
const numbered = (name: (number: string) => string) =>
  seriesOf(...['01', '02', '10', '11'].map(name));

describe('seriesName', () => {
  it.each<[string, (number: string) => string]>([
    ['Feldweg-Runde', (number) => `Feldweg-Runde ${number}`],
    ['Feldweg-Runde', (number) => `Feldweg-Runde #${number}`],
    ['Feldweg-Runde', (number) => `${number} – Feldweg-Runde`],
    ['Feldweg-Runde', (number) => `#${number}: Feldweg-Runde`],
    ['Feldweg-Runde', (number) => `Feldweg-Runde ${number}/40`],
    ['Feldweg-Runde', (number) => `Feldweg-Runde ${number} / 40`],
    ['Feldweg-Runde', (number) => `Feldweg-Runde (${number})`],
    ['Feldweg-Runde', (number) => `Feldweg-Runde [${number}/40]`],
    ['Feldweg-Runde', (number) => `Feldweg-Runde${number}`],
    ['Feldweg Runde', (number) => `  Feldweg \t ${number}   Runde `],
    ['Feldweg (Nord)', (number) => `Feldweg (Nord) ${number}`],
    ['Straße nach Süd!', (number) => `Straße nach Süd! ${number}`],
    ['Weg', (number) => `Weg ${number}`],
  ])('is %s for a numbered series', (expected, name) => {
    expect(numbered(name)).toBe(expected);
  });

  it('keeps a number that belongs to the name', () => {
    expect(numbered((number) => `B9-Runde #${number}`)).toBe('B9-Runde');
    expect(numbered((number) => `#${number} Route 66`)).toBe('Route 66');
    expect(numbered((number) => `Powertrail 2024 - ${number}`)).toBe(
      'Powertrail 2024',
    );
  });

  it('looks past the odd one out, a bonus say', () => {
    expect(seriesOf('Waldschleife 1', 'Waldschleife 2', 'Schatz')).toBe(
      'Waldschleife',
    );
  });

  it('is a name without numbers when the caches share one', () => {
    expect(seriesOf('Parkbank', 'Parkbank', 'Laterne 1')).toBe('Parkbank');
  });

  it('is empty when no more than half of the caches share a name', () => {
    expect(seriesOf('Weg 1', 'Weg 2', 'Bank', 'Laterne')).toBe('');
    expect(seriesOf('Bank', 'Laterne', 'Schild')).toBe('');
    expect(seriesOf()).toBe('');
  });

  it('is empty for a name too short to tell anything', () => {
    expect(numbered((number) => `PT ${number}`)).toBe('');
    expect(numbered((number) => `#${number}`)).toBe('');
  });

  it('takes the name most of them share, the first in plain order when two are as frequent', () => {
    expect(seriesOf('Weg 1 Teil 1', 'Weg 1 Teil 2', 'Weg 2 Teil 2')).toBe(
      'Weg 1 Teil',
    );
    expect(seriesOf('Zug A2 B1', 'Zug A2 B1')).toBe('Zug A B1');
    expect(seriesOf('Zug 2 b 1', 'Zug 2 b 1')).toBe('Zug 2 b');
    expect(seriesOf('Zug 2 b 1', 'Zug 2 b 1', 'Zug 2 b 3')).toBe('Zug 2 b');
  });

  it('is the same whatever the order of the caches', () => {
    const name = fc.constantFrom('Weg 1', 'Weg 2', '1 Weg 2', '2 Weg', 'Bank');
    fc.assert(
      fc.property(
        fc
          .array(name, { maxLength: 6 })
          .chain((names) =>
            fc.tuple(
              fc.constant(names),
              fc.shuffledSubarray(names, { minLength: names.length }),
            ),
          ),
        ([names, shuffled]) => {
          expect(seriesOf(...shuffled)).toBe(seriesOf(...names));
        },
      ),
    );
  });

  it('reads a hostile name in no time', () => {
    const hostile = [
      '1 '.repeat(50_000),
      `1${' '.repeat(100_000)}`,
      `a${'-'.repeat(100_000)}`,
    ];
    const start = performance.now();
    seriesOf(...hostile);
    expect(performance.now() - start).toBeLessThan(1_000);
  });
});
