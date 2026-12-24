// @vitest-environment jsdom
import JSZip from 'jszip';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildZip, fileOf, gpxOf, syntheticCache } from './gpx.test-support';
import { importFiles, MAX_ARCHIVE_ENTRIES } from './importFiles';

/** The archive with its end record deferring to Zip64 records, as a very large archive's does. */
function asZip64(zip: Uint8Array): Uint8Array {
  const directoryEnd = zip.length - 22;
  const end = new DataView(zip.slice(directoryEnd).buffer);
  const added = new DataView(new ArrayBuffer(56 + 20));
  added.setUint32(0, 0x06064b50, true);
  added.setUint32(4, 44, true);
  added.setUint32(24, end.getUint16(8, true), true);
  added.setUint32(32, end.getUint16(10, true), true);
  added.setUint32(40, end.getUint32(12, true), true);
  added.setUint32(48, end.getUint32(16, true), true);
  added.setUint32(56, 0x07064b50, true);
  added.setUint32(64, directoryEnd, true);
  added.setUint32(72, 1, true);
  end.setUint32(12, 0xffffffff, true);
  end.setUint32(16, 0xffffffff, true);
  return Uint8Array.of(
    ...zip.subarray(0, directoryEnd),
    ...new Uint8Array(added.buffer),
    ...new Uint8Array(end.buffer),
  );
}

async function zipOf(count: number): Promise<Uint8Array> {
  const entries: Record<string, string> = {
    'caches.gpx': gpxOf([syntheticCache(1)]),
  };
  for (let index = 1; index < count; index += 1) {
    entries[`note-${index}.txt`] = 'x';
  }
  return buildZip(entries);
}

async function reportOf(zip: Uint8Array) {
  return (await importFiles([fileOf(zip, 'pq.zip')])).files;
}

const TOO_LARGE = [{ name: 'pq.zip', cacheCount: 0, error: 'too-large' }];

describe('importFiles: archives of too many entries', () => {
  afterEach(() => vi.restoreAllMocks());

  it('refuses one before JSZip reads any entry', async () => {
    const zip = await zipOf(MAX_ARCHIVE_ENTRIES + 1);
    const load = vi.spyOn(JSZip, 'loadAsync');
    expect(await reportOf(zip)).toEqual(TOO_LARGE);
    expect(load).not.toHaveBeenCalled();
  });

  it('refuses a Zip64 archive once JSZip has read its directory', async () => {
    const zip = asZip64(await zipOf(MAX_ARCHIVE_ENTRIES + 1));
    expect(await reportOf(zip)).toEqual(TOO_LARGE);
  });

  it('reads a Zip64 archive within the limit', async () => {
    const zip = asZip64(await zipOf(MAX_ARCHIVE_ENTRIES));
    expect(await reportOf(zip)).toEqual([{ name: 'pq.zip', cacheCount: 1 }]);
  });
});
