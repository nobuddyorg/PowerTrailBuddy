import { expect, test } from '../fixture';

import { placeDevice } from '../helpers';
import { gpxFile, offset, QUICK_TRAIL } from '../pocketQuery';

test.use({ locale: 'en-GB' });

test.beforeEach(async ({ on, page, context }) => {
  await placeDevice(context, offset(-200));
  const app = on(page);
  await app.home.do.open();
  // Without the waypoints file, so no parking stands in for the start.
  await app.emptyState.do.importFiles([gpxFile('9876543.gpx', QUICK_TRAIL)]);
  await app.home.do.dismissImportSummary();
  await app.trails.do.openTrail(0);
  await app.trail.do.startAtNearestEnd();
});

test('the way back leads to where the walk began, after that cache was skipped and fetched too', async ({
  on,
  page,
}) => {
  const { walk } = on(page);
  const [first] = QUICK_TRAIL;
  await walk.do.skip();
  for (let left = QUICK_TRAIL.length - 1; left > 0; left -= 1) {
    await walk.do.found();
  }
  await walk.summary.do.fetchSkipped();

  await walk.do.found();

  const place = `${first.latitude.toFixed(6)},${first.longitude.toFixed(6)}`;
  await expect(walk.summary.locators.wayBack).toHaveAttribute(
    'href',
    new RegExp(`^geo:${place}`),
  );
});

test('takes a second tap on Undo for a bounce', async ({ on, page }) => {
  const { walk } = on(page);
  await walk.do.found();
  await walk.do.found();

  await walk.do.doubleTapUndo();
  // Had the bounce taken back or logged another, two more would not make three.
  await walk.do.found();
  await walk.do.found();

  await expect(walk.locators.progress).toHaveText('3/11');
  await expect(walk.locators.targetCode).toHaveText(QUICK_TRAIL[3].code);
});
