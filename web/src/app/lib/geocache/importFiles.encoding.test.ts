// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { buildZip, fileOf, gpxOf, syntheticCache } from './gpx.test-support';
import { importFiles } from './importFiles';

const cache = syntheticCache(1, { name: 'Müllers Größe' });
const gpx = gpxOf([cache]);

function utf16le(text: string): Uint8Array {
  const units = Uint16Array.from(text, (unit) => unit.charCodeAt(0));
  return new Uint8Array(units.buffer);
}

const documents: [string, Uint8Array][] = [
  ['UTF-16 with a byte order mark', utf16le(`\uFEFF${gpx}`)],
  [
    'windows-1252 as its declaration says',
    Uint8Array.from(gpx.replace('utf-8', 'windows-1252'), (character) =>
      character.charCodeAt(0),
    ),
  ],
];

describe('importFiles: documents that are not UTF-8', () => {
  for (const [label, bytes] of documents) {
    for (const name of ['caches.gpx', 'caches']) {
      it(`reads ${label} from a file named ${name}`, async () => {
        const result = await importFiles([fileOf(bytes, name)]);
        expect(result.caches).toEqual([{ ...cache, sources: ['caches'] }]);
      });
    }

    it(`reads ${label} from a zip`, async () => {
      const zip = await buildZip({ 'caches.gpx': bytes });
      const result = await importFiles([fileOf(zip, 'pq.zip')]);
      expect(result.caches).toEqual([{ ...cache, sources: ['caches'] }]);
    });
  }
});
