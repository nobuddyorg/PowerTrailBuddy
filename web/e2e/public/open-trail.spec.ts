import { expect, test } from '../fixture';

import { pocketQueryZip, QUICK_TRAIL } from '../pocketQuery';

test.use({ locale: 'en-GB' });

test.beforeEach(async ({ on, page }) => {
  const app = on(page);
  await app.home.do.open();
  await app.emptyState.do.importFiles([await pocketQueryZip()]);
  await app.home.do.dismissImportSummary();
  await app.trails.do.openTrail(0);
});

test.describe('an open trail', () => {
  test('stays open without the cache marked found in it, and gets it back on Undo', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await expect(app.trail.locators.rows).toHaveCount(11);
    await app.trail.row(0).do.expand();

    await app.trail.row(0).do.markFound();

    await expect(app.trail.locators.rows).toHaveCount(10);
    await expect(app.trail.locators.title).toHaveText('Trail #1');
    await expect(app.trail.locators.title).toBeFocused();

    await app.toast.do.undo();
    await expect(app.trail.locators.rows).toHaveCount(11);
  });

  test('is still there on Back from a cache ignored meanwhile', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trail.row(4).do.expand();
    await app.trail.row(4).do.showOnMap();
    await app.cache.do.ignore();

    await app.cache.do.back();

    await expect(app.trail.locators.rows).toHaveCount(10);
  });

  test('keeps its direction and the caches added while one of them is looked at', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trail.do.addPickup(0);
    await app.trail.do.reverse();

    await app.trail.do.openPickup(0);
    await app.cache.do.back();

    await expect(app.trail.locators.pickupSummary).toContainText('1 added');
    await expect(app.trail.locators.buttons.reverse).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await app.trail.do.startWalk();
    await expect(app.walk.locators.progress).toHaveText('0/12');
  });

  test('gives its direction and the caches added to a walk started at one of its caches', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trail.do.addPickup(0);
    await app.trail.do.reverse();
    await app.trail.row(4).do.expand();
    await app.trail.row(4).do.showOnMap();

    await app.cache.do.startWalkHere();

    await expect(app.walk.locators.targetCode).toHaveText(QUICK_TRAIL[6].code);
    await expect(app.walk.locators.progress).toHaveText('0/12');
    await app.walk.do.found();
    await expect(app.walk.locators.targetCode).toHaveText(QUICK_TRAIL[5].code);
  });
});
