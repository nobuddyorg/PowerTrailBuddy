import { expect, test } from '../fixture';

import { gpxFile, offset } from '../pocketQuery';

test.use({ locale: 'en-GB' });

/** Eight trails of 10 caches 60 m apart, 2 km from one another: more cards than any screen holds. */
const MANY_TRAILS = Array.from({ length: 80 }, (_, index) => ({
  code: `GCE2P${String(index).padStart(2, '0')}`,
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
    await expect(app.trails.locators.cards).toHaveCount(8);
    const card = app.trails.locators.cards.nth(6);
    await expect(card).not.toBeInViewport();

    await app.trails.do.openTrail(6);
    await expect(app.trail.locators.title).toBeInViewport();
    await expect(app.trail.locators.buttons.back).toBeInViewport({ ratio: 1 });

    await app.trail.do.back();
    await expect(card).toBeInViewport({ ratio: 1 });
    await expect(app.home.locators.homeLink).toBeInViewport({ ratio: 1 });
  });
});
