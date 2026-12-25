import { expect, test } from '../fixture';

import { holdFileReads } from '../helpers';
import {
  ALL_CACHES,
  gpxFile,
  LONG_TRAIL,
  notAPocketQuery,
  pocketQueryZip,
  queryRun,
  QUICK_TRAIL,
} from '../pocketQuery';

test.use({ locale: 'en-GB' });

test.describe('importing a Pocket Query', () => {
  test('ranks the trails it finds in a downloaded zip', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([await pocketQueryZip()]);

    await expect(app.home.locators.importSummary).toHaveText(
      `Imported ${ALL_CACHES.length} caches from 1 file.`,
    );
    await expect(app.trails.locators.cacheCount).toHaveText(
      `${ALL_CACHES.length} caches imported`,
    );
    await expect(app.trails.locators.count).toHaveText('2 trails');
    // The quick trail first: more caches per hour beats more caches.
    await expect(app.trails.card(0).locators.name).toHaveText('Trail #1');
    await expect(app.trails.card(0).locators.summary).toContainText(
      '11 caches',
    );
    await expect(app.trails.card(1).locators.summary).toContainText(
      '14 caches',
    );
  });

  test('explains how to get the next query once one is imported', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([gpxFile('9876543.gpx', QUICK_TRAIL)]);
    await expect(app.trails.locators.count).toHaveText('1 trail');
    await app.home.do.dismissImportSummary();

    await app.data.do.open();
    await expect(app.data.locators.links.pocketQueries).toBeHidden();
    await app.data.do.showQueryHelp();
    await expect(app.data.locators.links.pocketQueries).toHaveAttribute(
      'href',
      'https://www.geocaching.com/pocket/',
    );
    await app.data.do.importFiles([gpxFile('9876544.gpx', LONG_TRAIL)]);

    await expect(app.trails.locators.count).toHaveText('2 trails');
  });

  test('says which file of a batch it refused, and imports the rest', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([
      gpxFile('9876543.gpx'),
      notAPocketQuery(),
    ]);

    await expect(app.home.locators.importSummary).toContainText(
      `Imported ${ALL_CACHES.length} caches from 2 files.`,
    );
    await expect(app.home.locators.refusedFiles).toHaveText([
      'shopping-list.txt: not a geocache .zip or .gpx file',
    ]);
    await expect(app.trails.locators.count).toHaveText('2 trails');
  });

  test('says how many caches of a file it could not use', async ({
    on,
    page,
  }) => {
    const app = on(page);
    const unrated = QUICK_TRAIL.slice(0, 2).map((cache) => ({
      ...cache,
      difficulty: 0,
    }));
    await app.home.do.open();
    await app.emptyState.do.importFiles([
      gpxFile('9876543.gpx', [...unrated, ...LONG_TRAIL]),
    ]);

    await expect(app.home.locators.importSummary).toContainText(
      `Imported ${LONG_TRAIL.length} caches from 1 file.`,
    );
    await expect(app.home.locators.skippedCaches).toHaveText(
      '2 caches were left out: no usable coordinates or rating.',
    );
  });

  test('says over the map that a further import is running, until its summary', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([gpxFile('long.gpx', LONG_TRAIL)]);
    const release = await holdFileReads(page);

    await app.data.do.open();
    await app.data.do.startImport([gpxFile('quick.gpx', QUICK_TRAIL)]);

    await expect(app.home.locators.importProgress).toHaveText('Importing…');
    await expect(app.home.locators.importSummary).toBeHidden();
    await release();
    await expect(app.home.locators.importSummary).toContainText(
      `Imported ${QUICK_TRAIL.length} caches from 1 file.`,
    );
    await expect(app.home.locators.importProgress).toBeHidden();
  });

  test('reads a query a phone saved under another extension, and knows it again', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([gpxFile('9876543.gpx.xml')]);
    await expect(app.home.locators.importSummary).toHaveText(
      `Imported ${ALL_CACHES.length} caches from 1 file.`,
    );
    await app.home.do.dismissImportSummary();

    await app.data.do.open();
    await app.data.do.importFiles([
      gpxFile('9876543 (1).gpx', ALL_CACHES.slice(1)),
    ]);

    await expect(app.home.locators.removedCaches).toHaveText(
      'Removed 1 cache the query no longer lists.',
    );
  });

  test('importing the same file again adds nothing', async ({ on, page }) => {
    const app = on(page);
    await app.home.do.open();
    const zip = await pocketQueryZip();
    await app.emptyState.do.importFiles([zip]);
    await app.home.do.dismissImportSummary();

    await app.data.do.open();
    await app.data.do.importFiles([zip]);

    await app.data.do.open();
    await expect(app.data.locators.counts.caches).toHaveText(
      String(ALL_CACHES.length),
    );
    await expect(app.data.locators.counts.trails).toHaveText('2');
  });

  // A newer run of the query leaves out what was archived or found since: the walk must not lead there.
  test('a newer run of the same query removes the caches it no longer lists', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([await pocketQueryZip()]);
    await app.home.do.dismissImportSummary();
    const gone = QUICK_TRAIL.at(-1)!;
    const newerRun = ALL_CACHES.filter((cache) => cache.code !== gone.code);

    await app.data.do.open();
    await app.data.do.importFiles([gpxFile('9876543 (1).gpx', newerRun)]);

    await expect(app.home.locators.removedCaches).toHaveText(
      'Removed 1 cache the query no longer lists.',
    );
    await expect(app.trails.locators.cacheCount).toHaveText(
      `${ALL_CACHES.length - 1} caches imported`,
    );
    await expect(app.trails.card(0).locators.summary).toContainText(
      '10 caches',
    );
  });

  test('an older run picked together with a newer one brings back nothing', async ({
    on,
    page,
  }) => {
    const app = on(page);
    const caches = QUICK_TRAIL.slice(1);
    await app.home.do.open();

    await app.emptyState.do.importFiles([
      queryRun('9876543 (1).gpx', {
        caches,
        writtenAt: '2026-06-10T07:00:00Z',
      }),
      queryRun('9876543.gpx', {
        caches: QUICK_TRAIL,
        writtenAt: '2026-04-10T07:00:00Z',
      }),
    ]);

    await expect(app.trails.locators.cacheCount).toHaveText(
      `${caches.length} caches imported`,
    );
  });

  test('keeps what it imported across a reload', async ({ on, page }) => {
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([await pocketQueryZip()]);

    await app.home.do.reload();
    await expect(app.trails.locators.count).toHaveText('2 trails');
  });

  // Some exporters write a placeholder date; showing one used to take the whole app down.
  test('opens a cache whose file holds a log with an impossible date', async ({
    on,
    page,
  }) => {
    const app = on(page);
    const logs = [
      { type: 'Write note', date: '0000-00-00T00:00:00' },
      { type: 'Found it', date: '2026-09-01T00:00:00Z' },
    ];
    await app.home.do.open();
    await app.emptyState.do.importFiles([
      gpxFile('9876543.gpx', [{ ...QUICK_TRAIL[0], logs }]),
    ]);

    await app.trails.do.search(QUICK_TRAIL[0].code);
    await app.trails.do.openSearchResult();

    await expect(app.cache.locators.recentLogs).toHaveCount(1);
    await expect(app.cache.locators.recentLogs).toContainText('Found it');
  });

  test('warns about a cache its listing flags for maintenance, whatever its newest log says', async ({
    on,
    page,
  }) => {
    const app = on(page);
    const flagged = { ...QUICK_TRAIL[0], needsMaintenance: true };
    await app.home.do.open();
    await app.emptyState.do.importFiles([gpxFile('9876543.gpx', [flagged])]);

    await app.trails.do.search(flagged.code);
    await app.trails.do.openSearchResult();

    await expect(app.cache.locators.health).toHaveText('Needs maintenance');
    await expect(app.cache.locators.recentLogs).toContainText('Found it');
  });

  test('an older query picked last does not bring back what a newer one says is disabled', async ({
    on,
    page,
  }) => {
    const app = on(page);
    const [cache] = QUICK_TRAIL;
    await app.home.do.open();
    await app.emptyState.do.importFiles([
      queryRun('9876543.gpx', {
        caches: [{ ...cache, available: false }],
        writtenAt: '2026-06-10T07:00:00.1234567Z',
      }),
      queryRun('1234567.gpx', {
        caches: [cache],
        writtenAt: '2026-04-10T07:00:00.1234567Z',
      }),
    ]);

    await app.trails.do.search(cache.code);
    await app.trails.do.openSearchResult();

    await expect(app.cache.locators.health).toHaveText('Disabled');
  });

  test('tries the app out on the bundled sample data', async ({ on, page }) => {
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.trySample();

    await expect(app.home.locators.importSummary).toContainText('from 2 files');
    await expect(app.trails.locators.count).toHaveText('3 trails');
  });

  test('replaces the sample with the first query of the user', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.trySample();

    await app.data.do.open();
    await app.data.do.importFiles([await pocketQueryZip()]);

    await expect(app.trails.locators.cacheCount).toHaveText(
      `${ALL_CACHES.length} caches imported`,
    );
    await expect(app.trails.locators.count).toHaveText('2 trails');
    await expect(app.home.locators.removedCaches).toBeHidden();
  });
});
