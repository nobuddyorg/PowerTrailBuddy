import { expect, test } from '../fixture';

import { FOUND_CACHE, pocketQueryZip, QUICK_TRAIL } from '../pocketQuery';

test.use({ locale: 'en-GB' });

test.beforeEach(async ({ on, page }) => {
  const app = on(page);
  await app.home.do.open();
  await app.emptyState.do.importFiles([await pocketQueryZip()]);
  await app.home.do.dismissImportSummary();
});

test.describe('tapping a cache on the map', () => {
  // At this level the trail's caches are about ten pixels apart, less than a fingertip's reach.
  test('a tap on a dense trail opens the cache under the finger, not its neighbour', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trails.do.openTrail(0);
    await app.map.do.zoomOutTo(14);

    await app.map.do.tapAt(QUICK_TRAIL[5]);

    await expect(app.cache.locators.code).toHaveText(QUICK_TRAIL[5].code);
  });

  test('a cache on no trail opens with a tap too', async ({ on, page }) => {
    const app = on(page);
    await app.trails.do.openTrail(0);

    await app.map.do.tapAt(FOUND_CACHE);

    await expect(app.cache.locators.code).toHaveText(FOUND_CACHE.code);
  });
});
