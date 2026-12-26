import { expect, test } from '../fixture';

import { desktopHeights, downloadedBytes, expectInOneRow } from '../helpers';
import {
  ALL_CACHES,
  fieldNotesFile,
  gpxFile,
  LONG_TRAIL,
  notAPocketQuery,
  pocketQueryZip,
  QUICK_TRAIL,
} from '../pocketQuery';

test.use({ locale: 'en-GB' });

test.describe('the data on this device', () => {
  test('counts what is stored and when it was imported', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([await pocketQueryZip()]);
    await app.home.do.dismissImportSummary();

    await app.data.do.open();

    await expect(app.data.locators.counts.caches).toHaveText(
      String(ALL_CACHES.length),
    );
    await expect(app.data.locators.counts.trails).toHaveText('2');
    await expect(app.data.locators.counts.locallyFound).toHaveText('0');
    await expect(app.data.locators.lastImport).toHaveText(/\d/);
  });

  test('scrolls what the keyboard reaches into view, with the help open', async ({
    on,
    page,
  }) => {
    // Too low for the dialog, which would fit a usual desktop window without scrolling.
    await page.setViewportSize({ width: 1280, height: 480 });
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([await pocketQueryZip()]);
    await app.data.do.open();
    await app.data.do.showQueryHelp();

    const { importButton, importInput, links } = app.data.locators;
    await links.pocketQueries.focus();
    await page.keyboard.press('Tab');

    await expect(importInput).toBeFocused();
    await expect(importButton).toBeInViewport({ ratio: 1 });
  });

  for (const language of ['de', 'en'] as const) {
    test(`fits a desktop window in line and without scrolling, even with the help open: ${language}`, async ({
      on,
      page,
      isMobile,
    }) => {
      const app = on(page);
      await app.home.do.open();
      await app.emptyState.do.importFiles([await pocketQueryZip()]);
      await app.settings.do.open();
      await app.settings.do.switchLanguage(language);
      await app.settings.do.close();
      await app.data.do.open();
      await app.data.do.showQueryHelp();

      const { buttons, counts, fieldNotes, importButton, links } =
        app.data.locators;
      for (const height of desktopHeights(isMobile)) {
        await page.setViewportSize({ width: 1366, height });
        for (const control of [
          counts.caches,
          links.pocketQueries,
          importButton,
          links.uploadDrafts,
          buttons.clear,
        ])
          await expect(control).toBeInViewport({ ratio: 1 });
        await expectInOneRow([importButton, fieldNotes.button, buttons.clear]);
      }
    });
  }

  test('links to the drafts upload without a walk in progress', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([await pocketQueryZip()]);
    await app.home.do.dismissImportSummary();

    await app.data.do.open();

    await expect(app.data.locators.links.uploadDrafts).toHaveAttribute(
      'href',
      'https://www.geocaching.com/my/uploadfieldnotes.aspx',
    );
  });

  test('loads saved field notes and saves them again with a log text', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([await pocketQueryZip()]);
    await app.home.do.dismissImportSummary();
    await app.data.do.open();

    await app.data.do.loadFieldNotes(
      fieldNotesFile([
        'GC0FN1,2026-06-01T10:10Z,Found it,""',
        'GC0FN2,2026-06-01T10:20Z,Didn\'t find it,"old text"',
      ]),
    );
    await expect(app.data.locators.fieldNotes.read).toHaveText(
      '2 visits read.',
    );
    await app.data.do.writeLogText('TFTC');
    const notes = await app.data.do.saveFieldNotes();

    expect(notes.suggestedFilename()).toBe('geocache_visits.txt');
    const bytes = await downloadedBytes(notes);
    expect([...bytes.subarray(0, 2)]).toEqual([0xff, 0xfe]);
    expect(bytes.subarray(2).toString('utf16le')).toBe(
      'GC0FN1,2026-06-01T10:10Z,Found it,"TFTC"\r\n' +
        'GC0FN2,2026-06-01T10:20Z,Didn\'t find it,"TFTC"\r\n',
    );
  });

  test('says why a file is not field notes', async ({ on, page }) => {
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([await pocketQueryZip()]);
    await app.home.do.dismissImportSummary();
    await app.data.do.open();

    await app.data.do.loadFieldNotes(notAPocketQuery());
    await expect(app.data.locators.fieldNotes.problem).toContainText(
      'not a field notes file',
    );
    await expect(app.data.locators.buttons.saveFieldNotes).toBeHidden();

    await app.data.do.loadFieldNotes(
      fieldNotesFile(['GC0FN1,2026-06-01T10:10Z,Found it,""', 'nonsense']),
    );
    await expect(app.data.locators.fieldNotes.problem).toContainText('Line 2');
  });

  test('fills the whole screen on a phone', async ({ on, page, isMobile }) => {
    test.skip(!isMobile, 'a sheet over the app on a wider screen');
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([await pocketQueryZip()]);
    await app.home.do.dismissImportSummary();

    await app.data.do.open();

    expect(await app.data().boundingBox()).toEqual({
      x: 0,
      y: 0,
      ...page.viewportSize(),
    });
  });

  test('merges another import into what is there', async ({ on, page }) => {
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([
      gpxFile('long-trail.gpx', LONG_TRAIL),
    ]);
    await expect(app.trails.locators.count).toHaveText('1 trail');

    await app.data.do.open();
    await app.data.do.importFiles([await pocketQueryZip()]);

    await expect(app.trails.locators.count).toHaveText('2 trails');
  });

  test('removes one imported query and keeps the others', async ({
    on,
    page,
  }) => {
    const app = on(page);
    const shared = LONG_TRAIL[0];
    await app.home.do.open();
    await app.emptyState.do.importFiles([
      gpxFile('26071826.gpx', LONG_TRAIL),
      gpxFile('26071827.gpx', [...QUICK_TRAIL, shared]),
    ]);
    await app.home.do.dismissImportSummary();
    await expect(app.trails.locators.count).toHaveText('2 trails');

    await app.data.do.open();
    await expect(app.data.locators.queries).toContainText([
      `${LONG_TRAIL.length} caches, such as “${shared.name}”`,
      `${QUICK_TRAIL.length + 1} caches, such as “${shared.name}”`,
    ]);
    await app.data.do.removeQuery('26071827');

    await expect(app.trails.locators.count).toHaveText('1 trail');
    await expect(app.trails.locators.cacheCount).toHaveText(
      `${LONG_TRAIL.length} caches imported`,
    );
    await app.home.do.reload();
    await app.data.do.open();
    await expect(app.data.locators.queries).toHaveCount(1);
    await expect(app.data.locators.queries).toContainText('26071826');
  });

  test('clearing it returns to the first run, for good', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([await pocketQueryZip()]);

    await app.data.do.open();
    await app.data.do.clearAll();

    await app.home.do.reload();
    await expect(app.emptyState()).toBeVisible();
  });
});
