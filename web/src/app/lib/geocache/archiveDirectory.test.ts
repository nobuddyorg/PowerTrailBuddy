import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

import { listsMoreEntriesThan } from './archiveDirectory';

interface HeaderSpec {
  name?: number;
  extra?: number;
  comment?: number;
}

/** A central-directory header with name, extra field and comment of the given lengths. */
function header({ name = 0, extra = 0, comment = 0 }: HeaderSpec = {}) {
  const view = new DataView(new ArrayBuffer(46 + name + extra + comment));
  view.setUint32(0, 0x02014b50, true);
  view.setUint16(28, name, true);
  view.setUint16(30, extra, true);
  view.setUint16(32, comment, true);
  return new Uint8Array(view.buffer);
}

function endRecord(directorySize: number) {
  const view = new DataView(new ArrayBuffer(22));
  view.setUint32(0, 0x06054b50, true);
  view.setUint32(12, directorySize, true);
  return new Uint8Array(view.buffer);
}

function joined(...parts: Uint8Array[]): Uint8Array {
  return Uint8Array.from(parts.flatMap((part) => [...part]));
}

/** The headers and an end record giving their size, with nothing before them. */
function directory(...headers: Uint8Array[]): Uint8Array {
  const body = joined(...headers);
  return joined(body, endRecord(body.length));
}

async function zipOf(
  count: number,
  options: JSZip.JSZipGeneratorOptions = {},
): Promise<Uint8Array> {
  const zip = new JSZip();
  for (let index = 0; index < count; index += 1) {
    zip.file(`note-${index}.txt`, 'x', { comment: 'c'.repeat(index) });
  }
  const bytes = await zip.generateAsync({ ...options, type: 'uint8array' });
  return new Uint8Array(bytes);
}

/** The number of entries found, by raising the limit until it holds. */
function countOf(bytes: Uint8Array): number {
  let limit = 0;
  while (listsMoreEntriesThan(limit, bytes)) limit += 1;
  return limit;
}

describe('listsMoreEntriesThan', () => {
  for (const count of [0, 1, 7]) {
    it(`counts the ${count} entries of an archive`, async () => {
      expect(countOf(await zipOf(count))).toBe(count);
    });
  }

  it('counts past an archive comment and bytes before the archive', async () => {
    const zip = await zipOf(3, { comment: 'synthetic '.repeat(20) });
    expect(countOf(joined(new Uint8Array(100), zip))).toBe(3);
  });

  it('counts in a view that starts inside its buffer', () => {
    const bytes = joined(new Uint8Array(9), directory(header(), header()));
    expect(countOf(bytes.subarray(9))).toBe(2);
  });

  it('steps over names, extra fields and comments of any length', () => {
    const headers = [{ name: 300 }, { extra: 301 }, { comment: 302 }, {}];
    expect(countOf(directory(...headers.map(header)))).toBe(4);
  });

  it('counts headers whatever number the end record gives', () => {
    const bytes = directory(header(), header(), header());
    new DataView(bytes.buffer).setUint16(bytes.length - 22 + 10, 1, true);
    expect(countOf(bytes)).toBe(3);
  });

  it('stops where something else than a header stands', () => {
    const bytes = directory(header(), new Uint8Array(46), header());
    expect(countOf(bytes)).toBe(1);
  });

  it('uses the last end record', () => {
    const bytes = joined(directory(header()), directory(header(), header()));
    expect(countOf(bytes)).toBe(2);
  });

  const unfollowable: [string, Uint8Array][] = [
    ['nothing', new Uint8Array()],
    ['fewer bytes than an end record', new Uint8Array(21)],
    ['no end record', joined(header(), header())],
    [
      'a directory that would start before the file, as with Zip64',
      joined(header(), endRecord(0xffffffff)),
    ],
  ];
  for (const [label, bytes] of unfollowable) {
    it(`finds no entries in ${label}`, () => {
      expect(listsMoreEntriesThan(0, bytes)).toBe(false);
    });
  }

  it('stops at a header whose lengths lead out of the file', () => {
    const lying = header();
    new DataView(lying.buffer).setUint16(28, 0xffff, true);
    expect(countOf(directory(lying, header()))).toBe(1);
  });
});
