import { expect, test } from '../fixture';

import { pocketQueryZip } from '../pocketQuery';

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
