// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { buildZip, fileOf, gpxOf, syntheticCache } from './gpx.test-support';
import { importFiles } from './importFiles';
import type { Geocache } from './types';

const APRIL = '2001-04-10T07:00:00.1234567Z';
const JUNE = '2001-06-10T07:00:00.1234567Z';

/** A document listing one cache under `name`, with the root `<time>` given, or none. */
function run(name: string, writtenAt?: string): string {
  const time = writtenAt === undefined ? '' : `<time>${writtenAt}</time>`;
  return gpxOf([syntheticCache(1, { name })]).replace(
    '<bounds',
    `${time}<bounds`,
  );
}

async function importedFrom(documents: readonly string[]): Promise<Geocache[]> {
  const files = documents.map((gpx, index) => fileOf(gpx, `${index}.gpx`));
  return (await importFiles(files)).caches;
}

describe('importFiles: one cache in documents of different age', () => {
  const cases: [string, string[], string][] = [
    [
      'the newer one given first',
      [run('June', JUNE), run('April', APRIL)],
      'June',
    ],
    [
      'the newer one given last',
      [run('April', APRIL), run('June', JUNE)],
      'June',
    ],
    ['equal dates', [run('first', JUNE), run('second', JUNE)], 'second'],
    ['no dates', [run('first'), run('second')], 'second'],
    ['no date on the first', [run('first'), run('second', APRIL)], 'second'],
    ['no date on the second', [run('first', JUNE), run('second')], 'second'],
    [
      'an unreadable date',
      [run('first', JUNE), run('second', 'today')],
      'second',
    ],
  ];
  for (const [label, documents, winner] of cases) {
    it(`takes the data of the ${winner} document with ${label}, and the queries of both`, async () => {
      expect(await importedFrom(documents)).toEqual([
        syntheticCache(1, { name: winner, sources: ['0', '1'] }),
      ]);
    });
  }

  it('keeps the newest of three, wherever it stands', async () => {
    const may = run('May', '2001-05-10T07:00:00Z');
    const [cache] = await importedFrom([
      run('June', JUNE),
      run('April', APRIL),
      may,
    ]);
    expect(cache).toEqual(
      syntheticCache(1, { name: 'June', sources: ['0', '1', '2'] }),
    );
  });

  it('compares the documents inside one zip the same way', async () => {
    const zip = await buildZip({
      'june.gpx': run('June', JUNE),
      'april.gpx': run('April', APRIL),
    });
    const { caches } = await importFiles([fileOf(zip, 'pq.zip')]);
    expect(caches).toEqual([
      syntheticCache(1, { name: 'June', sources: ['april', 'june'] }),
    ]);
  });
});
