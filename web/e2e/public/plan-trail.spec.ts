import { expect, test } from '../fixture';

import { downloadedBytes } from '../helpers';
import { pocketQueryZip, QUICK_TRAIL } from '../pocketQuery';

test.use({ locale: 'en-GB' });

test.describe('planning a walk on a trail', () => {
  test.beforeEach(async ({ on, page }) => {
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([await pocketQueryZip()]);
    await app.home.do.dismissImportSummary();
  });

  test('tells the trails apart by the name their caches share', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await expect(app.trails.card(0).locators.series).toHaveText(
      'E2E GCE2B stop',
    );
    await expect(app.trails.card(1).locators.series).toHaveText(
      'E2E GCE2A stop',
    );
    await app.trails.do.openTrail(0);
    await expect(app.trail.locators.series).toHaveText('E2E GCE2B stop');
  });

  test('exports the caches added from close by, where the walk fetches them', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trails.do.openTrail(0);
    await app.trail.do.addPickup(0);

    const download = await app.trail.do.exportGpx();

    const gpx = (await downloadedBytes(download)).toString('utf8');
    const route = [...gpx.matchAll(/<rtept[^>]*><name>(\w+)<\/name>/g)];
    const codes = QUICK_TRAIL.map((cache) => cache.code);
    expect(route.map((match) => match[1])).toEqual([
      ...codes.slice(0, 4),
      'GCE2D01',
      ...codes.slice(4),
    ]);
  });
});
