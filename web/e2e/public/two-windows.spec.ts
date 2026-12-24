import { expect, test } from '../fixture';

import { lookAt, placeDevice } from '../helpers';
import {
  gpxFile,
  LONG_TRAIL,
  offset,
  pocketQueryZip,
  QUICK_TRAIL,
} from '../pocketQuery';

test.use({ locale: 'en-GB' });

const codes = QUICK_TRAIL.map((cache) => cache.code);

// The installed app and a browser tab, both on the walk in progress.
test.describe('two open windows', () => {
  test('one goes on with the walk where the other left it', async ({
    on,
    page,
    context,
  }) => {
    await placeDevice(context, offset(-200));
    const first = on(page);
    await first.home.do.open();
    await first.emptyState.do.importFiles([await pocketQueryZip()]);
    await first.home.do.dismissImportSummary();
    await first.trails.do.openTrail(0);
    await first.trail.do.startWalk();

    const otherPage = await context.newPage();
    const second = on(otherPage);
    await second.home.do.open();
    await expect(second.walk.locators.targetCode).toHaveText(codes[0]);

    await first.walk.do.found();
    await first.walk.do.dnf();
    await expect(second.walk.locators.targetCode).toHaveText(codes[0]);

    await lookAt(otherPage);
    await expect(second.walk.locators.targetCode).toHaveText(codes[2]);
    await second.walk.do.found();

    await lookAt(page);
    await expect(first.walk.locators.progress).toHaveText('3/11');
    await expect(first.walk.locators.targetCode).toHaveText(codes[3]);

    await first.walk.do.finish();
    await first.walk.summary.do.exportFieldNotes();
    await first.walk.summary.do.backToTrails();
    await lookAt(otherPage);
    await expect(second.walk()).toBeHidden();
  });

  test('a query removed in one is gone from the other', async ({
    on,
    page,
    context,
  }) => {
    const first = on(page);
    await first.home.do.open();
    await first.emptyState.do.importFiles([
      gpxFile('26071826.gpx', LONG_TRAIL),
      gpxFile('26071827.gpx', QUICK_TRAIL),
    ]);
    await first.home.do.dismissImportSummary();
    const otherPage = await context.newPage();
    const second = on(otherPage);
    await second.home.do.open();
    await expect(second.trails.locators.count).toHaveText('2 trails');

    await first.data.do.open();
    await first.data.do.removeQuery('26071827');
    // The dialog closes before the removal is stored.
    await expect(first.trails.locators.count).toHaveText('1 trail');
    await lookAt(otherPage);

    await expect(second.trails.locators.count).toHaveText('1 trail');
    await second.data.do.open();
    await expect(second.data.locators.queries).toHaveCount(1);
  });
});
