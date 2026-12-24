// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import {
  buildGpx,
  buildZip,
  fileOf,
  type WaypointSpec,
} from './gpx.test-support';
import { importFiles } from './importFiles';

/** As c:geo writes a cache whose rating it never loaded, when `difficulty` is 0. */
function rated(number: number, difficulty: number): WaypointSpec {
  return {
    code: `GC0TEST${number}`,
    lat: 10,
    lon: 20,
    cache: { difficulty, terrain: 1 },
  };
}

const stage: WaypointSpec = { code: 'S10TEST1', lat: 10, lon: 20 };

async function filesOf(...files: File[]) {
  return (await importFiles(files)).files;
}

describe('importFiles: caches it cannot use', () => {
  it('counts the caches a file listed with an unusable rating, not its stages', async () => {
    const gpx = buildGpx([rated(1, 1), rated(2, 0), rated(3, 0), stage]);
    expect(await filesOf(fileOf(gpx, 'cgeo.gpx'))).toEqual([
      { name: 'cgeo.gpx', cacheCount: 1, skippedCount: 2 },
    ]);
  });

  it('says nothing of left-out caches when there are none', async () => {
    const [file] = await filesOf(
      fileOf(buildGpx([rated(1, 1), stage]), 'pq.gpx'),
    );
    expect(file).toStrictEqual({ name: 'pq.gpx', cacheCount: 1 });
  });

  it('adds them up over the files of an archive', async () => {
    const zip = await buildZip({
      'a.gpx': buildGpx([rated(1, 0), rated(2, 1)]),
      'b.gpx': buildGpx([rated(3, 0), rated(4, 0)]),
    });
    expect(await filesOf(fileOf(zip, 'pq.zip'))).toEqual([
      { name: 'pq.zip', cacheCount: 1, skippedCount: 3 },
    ]);
  });

  it('reports none for a file refused as a whole', async () => {
    const zip = await buildZip({
      'a.gpx': buildGpx([rated(1, 0)]),
      'b.gpx': 'not xml',
    });
    const [refused] = await filesOf(fileOf(zip, 'pq.zip'));
    expect(refused).toStrictEqual({
      name: 'pq.zip',
      cacheCount: 0,
      error: 'unreadable',
    });

    const past = await importFiles(
      [fileOf(buildGpx([rated(1, 1), rated(2, 1), rated(3, 0)]), 'pq.gpx')],
      { maxCaches: 1 },
    );
    expect(past.files[0]).toStrictEqual({
      name: 'pq.gpx',
      cacheCount: 0,
      error: 'too-large',
    });
  });
});
