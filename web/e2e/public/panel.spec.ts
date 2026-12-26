import { expect, test } from '../fixture';

import { expectInOneRow } from '../helpers';
import { gpxFile, offset } from '../pocketQuery';

test.use({ locale: 'en-GB' });

/** Sixteen trails of 10 caches 60 m apart, 2 km from one another: more cards than any screen holds. */
const MANY_TRAILS = Array.from({ length: 160 }, (_, index) => ({
  code: `GCE2P${String(index).padStart(3, '0')}`,
  name: `E2E panel stop ${index}`,
  ...offset((index % 10) * 60, Math.floor(index / 10) * 2000),
}));

test.describe('the panel', () => {
  test('shows a trail opened far down the list from its top, and its card again on Back', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([gpxFile('many.gpx', MANY_TRAILS)]);
    await app.home.do.dismissImportSummary();
    await expect(app.trails.locators.cards).toHaveCount(16);
    const card = app.trails.locators.cards.nth(14);
    await expect(card).not.toBeInViewport();

    await app.trails.do.openTrail(14);
    await expect(app.trail.locators.title).toBeInViewport();
    await expect(app.trail.locators.buttons.back).toBeInViewport({ ratio: 1 });

    await app.trail.do.back();
    await expect(card).toBeInViewport({ ratio: 1 });
    await expect(app.home.locators.homeLink).toBeInViewport({ ratio: 1 });
  });

  for (const language of ['de', 'en'] as const) {
    test(`stands trails and caches side by side on a desktop, in line: ${language}`, async ({
      on,
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      const app = on(page);
      await app.home.do.open();
      await app.emptyState.do.importFiles([gpxFile('many.gpx', MANY_TRAILS)]);
      await app.home.do.dismissImportSummary();
      await app.settings.do.open();
      await app.settings.do.switchLanguage(language);
      await app.settings.do.close();

      const { buttons, cards, inputs } = app.trails.locators;
      await expectInOneRow([
        inputs.time,
        buttons.filter('short'),
        buttons.filter('near'),
      ]);
      await expectInOneRow([cards.nth(0), cards.nth(1)]);
      await expectInOneRow([cards.nth(2), cards.nth(3)]);

      await app.trails.do.openTrail(0);
      const { rows } = app.trail.locators;
      await expectInOneRow([rows.nth(0), rows.nth(1)]);
      await expectInOneRow([rows.nth(8), rows.nth(9)]);
    });
  }
});
