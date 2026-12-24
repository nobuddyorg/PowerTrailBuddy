import { expect, test } from '../fixture';

import { failMapTiles, fakeMapTiles } from '../helpers';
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

  test('a tap keeps the zoom, and Back from a cache shows its trail whole again', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trails.do.openTrail(0);
    const trailZoom = await app.map.settledZoom();

    await app.map.do.tapAt(QUICK_TRAIL[5]);
    await expect(app.cache.locators.code).toHaveText(QUICK_TRAIL[5].code);
    expect(await app.map.settledZoom()).toBe(trailZoom);
    await app.cache.do.back();

    await app.trail.row(5).do.expand();
    await app.trail.row(5).do.showOnMap();
    expect(await app.map.settledZoom()).toBeGreaterThan(trailZoom);
    await app.cache.do.back();
    expect(await app.map.settledZoom()).toBe(trailZoom);
  });

  test('a cache on no trail opens with a tap too', async ({ on, page }) => {
    const app = on(page);
    await app.trails.do.openTrail(0);

    await app.map.do.tapAt(FOUND_CACHE);

    await expect(app.cache.locators.code).toHaveText(FOUND_CACHE.code);
  });
});

test.describe('map tiles', () => {
  test('that failed are asked for again once the network is back', async ({
    on,
    page,
    context,
  }) => {
    await failMapTiles(page);
    const app = on(page);
    // A closer view, so of tiles the browser has not loaded before.
    await app.trails.do.openTrail(0);
    await app.map.do.awaitFailedTiles();
    await context.setOffline(true);

    // The newest route answers, so the tile server is up again.
    await fakeMapTiles(page);
    await context.setOffline(false);

    await expect(app.map.locators.missingTiles).toHaveCount(0);
  });
});
