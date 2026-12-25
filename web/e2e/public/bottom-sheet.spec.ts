import type { Locator, Page } from '@playwright/test';

import { expect, test } from '../fixture';

import { placeDevice } from '../helpers';
import type { createPageTree } from '../pages';
import { offset, pocketQueryZip } from '../pocketQuery';

type Pages = ReturnType<typeof createPageTree>;

// Phone-sized in every project, desktop engines included: the sheet exists only below the wide layout.
test.use({ locale: 'en-GB', viewport: { width: 400, height: 800 } });

test.beforeEach(async ({ on, page }) => {
  const app = on(page);
  await app.home.do.open();
  await app.emptyState.do.importFiles([await pocketQueryZip()]);
  await app.home.do.dismissImportSummary();
});

test.describe('the panel over the map on a phone', () => {
  test('opens at half height and grows when its handle is tapped', async ({
    on,
    page,
  }) => {
    const sheet = on(page).bottomSheet;
    await expect(sheet()).toHaveAttribute('data-snap', 'half');

    await sheet.do.tapHandle();

    await expect(sheet()).toHaveAttribute('data-snap', 'full');
  });

  test('moves between heights from the keyboard', async ({ on, page }) => {
    const sheet = on(page).bottomSheet;

    await sheet.do.pressOnHandle('ArrowDown');
    await expect(sheet()).toHaveAttribute('data-snap', 'peek');
    await sheet.do.pressOnHandle('End');
    await expect(sheet()).toHaveAttribute('data-snap', 'full');
  });

  test('follows a drag of its handle', async ({ on, page }) => {
    const sheet = on(page).bottomSheet;

    await sheet.do.dragHandle(300);

    await expect(sheet()).toHaveAttribute('data-snap', 'full');
  });

  test('makes room for the search, and shows the cache picked on the map again', async ({
    on,
    page,
  }) => {
    const app = on(page);

    await app.trails.locators.inputs.search.focus();
    await expect(app.bottomSheet()).toHaveAttribute('data-snap', 'full');
    await app.trails.do.search('GCE2B05');
    await app.trails.do.openSearchResult();

    await expect(app.bottomSheet()).toHaveAttribute('data-snap', 'half');
  });

  test('frames a trail chosen at full height as it does at half height', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trails.do.openTrail(0);
    const zoomAtHalf = await app.map.settledZoom();
    const placeAtHalf = await app.map.locators.badges.first().boundingBox();
    await app.trail.do.back();

    await app.bottomSheet.do.pressOnHandle('End');
    await app.trails.do.openTrail(0);

    expect(await app.map.settledZoom()).toBe(zoomAtHalf);
    expect(await app.map.locators.badges.first().boundingBox()).toEqual(
      placeAtHalf,
    );
  });
});

test.describe("OpenStreetMap's credit on the smallest phone", () => {
  test.use({ viewport: { width: 320, height: 568 } });

  test('stays in sight above the sheet, clear of the map buttons', async ({
    on,
    page,
  }) => {
    const app = on(page);
    const { attribution, otherCaches } = app.map.locators;
    const heightLeft = async () => {
      const credit = (await attribution.boundingBox())!;
      const sheet = (await app.bottomSheet().boundingBox())!;
      return Math.round(sheet.y - (credit.y + credit.height));
    };
    await expect.poll(heightLeft).toBeGreaterThanOrEqual(0);
    // A trial click passes only when nothing lies over the middle of the credit.
    await attribution.click({ trial: true });

    const credit = (await attribution.boundingBox())!;
    const button = (await otherCaches.boundingBox())!;
    expect(credit.x + credit.width).toBeLessThanOrEqual(button.x);

    await app.bottomSheet.do.pressOnHandle('Home');
    await expect.poll(heightLeft).toBeGreaterThanOrEqual(0);
    await attribution.click({ trial: true });
  });
});

test.describe('a phone held sideways', () => {
  test.use({ viewport: { width: 860, height: 360 } });

  test('shows every trail, not one spot from close by', async ({
    on,
    page,
  }) => {
    // Leaflet's level for a fit without room is the closest one the app allows, 17.
    expect(await on(page).map.settledZoom()).toBeLessThan(15);
  });

  test('can be made small again from full height', async ({ on, page }) => {
    const app = on(page);
    await app.trails.locators.inputs.search.focus();
    await expect(app.bottomSheet()).toHaveAttribute('data-snap', 'full');

    await app.bottomSheet.do.tapHandle();

    await expect(app.bottomSheet()).toHaveAttribute('data-snap', 'peek');
  });
});

test.describe('turning a phone sideways', () => {
  async function turn(app: Pages, page: Page) {
    await page.setViewportSize({ width: 800, height: 400 });
    await expect
      .poll(async () => (await app.map().boundingBox())!.width)
      .toBe(800);
    await app.map.settledZoom();
  }

  /** Waits until the element is on the part of the map the panel leaves in sight. */
  async function expectInSight(app: Pages, element: Locator) {
    await expect
      .poll(async () => {
        const box = (await element.boundingBox())!;
        const map = (await app.map().boundingBox())!;
        const sheet = (await app.bottomSheet().boundingBox())!;
        return box.y >= map.y && box.y + box.height <= sheet.y;
      })
      .toBe(true);
  }

  test('keeps the open trail in sight', async ({ on, page }) => {
    const app = on(page);
    await app.trails.do.openTrail(0);
    await app.map.settledZoom();

    await turn(app, page);

    await expectInSight(app, app.map.locators.badges.first());
  });

  test('fits it to the size the turn ends at when it comes in steps', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trails.do.openTrail(0);
    await app.map.settledZoom();
    await turn(app, page);
    const atOnce = await app.map.settledZoom();

    // So narrow that the trail needs another zoom, which Leaflet is still animating as the last size comes.
    await page.setViewportSize({ width: 200, height: 600 });
    await turn(app, page);

    expect(await app.map.settledZoom()).toBe(atOnce);
  });

  test('keeps it in sight at the zoom the user set by hand', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trails.do.openTrail(0);
    await app.map.do.zoomOut();
    const zoom = await app.map.settledZoom();

    await turn(app, page);

    await expectInSight(app, app.map.locators.badges.first());
    expect(await app.map.settledZoom()).toBe(zoom);
  });

  test('keeps it in sight where the user lowered the panel and dragged the map', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trails.do.openTrail(0);
    await app.map.settledZoom();
    await app.bottomSheet.do.pressOnHandle('ArrowDown');
    await expect(app.bottomSheet()).toHaveAttribute('data-snap', 'peek');
    await app.map.do.dragDown(320);
    await expectInSight(app, app.map.locators.badges.first());

    await turn(app, page);

    await expectInSight(app, app.map.locators.badges.first());
  });

  test('keeps the user in sight while the map follows them, with no new position', async ({
    on,
    page,
    context,
  }) => {
    await placeDevice(context, offset(-200));
    const app = on(page);
    await app.map.do.locate();
    await expect(app.map.locators.position).toBeVisible();
    await app.map.settledZoom();

    await turn(app, page);

    await expectInSight(app, app.map.locators.position);
  });
});

test.describe('typing on a touch screen', () => {
  // Under 16 px, iOS zooms the page into the field; 320 px is the narrowest phone.
  test.use({ viewport: { width: 320, height: 640 } });

  test('fields are large enough not to zoom the page, and still fit it', async ({
    on,
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'a mouse keeps the smaller text');
    const { search, sort, time } = on(page).trails.locators.inputs;

    await expect(search).toHaveCSS('font-size', '16px');
    await expect(sort).toHaveCSS('font-size', '16px');
    await expect(time).toHaveCSS('font-size', '16px');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    for (const field of [search, sort, time]) {
      const box = await field.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(320);
    }
  });
});
