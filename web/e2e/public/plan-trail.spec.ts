import { expect, test } from '../fixture';

import { downloadedBytes, placeDevice, setClock } from '../helpers';
import { gpxFile, offset, pocketQueryZip, QUICK_TRAIL } from '../pocketQuery';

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

  test('in the evening, says when to start tomorrow, and marks no trail as after dark', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await setClock(page, '2026-12-04T19:00:00Z');
    await app.home.do.reload();
    await expect(app.trails.locators.cards).toHaveCount(2);
    await expect(app.trails.card(0).locators.dark).toBeHidden();
    await expect(app.trails.card(1).locators.dark).toBeHidden();

    await app.trails.do.openTrail(0);

    await expect(app.trail.locators.daylight).toContainText('The sun set at');
    await expect(app.trail.locators.daylightStart).toHaveText(
      /^For daylight all the way, start between .+ and .+\.$/,
    );
  });

  test('says how far the parking is from where the walk starts', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trails.do.openTrail(0);
    // Only the first cache's owner lists one, 50 m from it; the other end is 600 m on.
    await expect(app.trail.locators.parking).toContainText(
      '50 m from the first cache',
    );

    await app.trail.do.reverse();

    await expect(app.trail.locators.parking).toContainText(
      '640 m from the first cache',
    );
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

test.describe('a trail that closes into a circle', () => {
  // Twelve caches on a circle of 150 m radius, 78 m apart.
  const onCircle = (index: number, radius: number) => {
    const angle = (index / 12) * 2 * Math.PI;
    return offset(radius * Math.cos(angle), radius * Math.sin(angle));
  };
  const circle = Array.from({ length: 12 }, (_, index) => ({
    code: `GCE2R${String(index + 1).padStart(2, '0')}`,
    name: `E2E circle ${index + 1}`,
    ...onCircle(index, 150),
  }));

  test('starts at the cache next to the user, whichever it is', async ({
    on,
    page,
    context,
  }) => {
    const nearest = circle[5];
    await placeDevice(context, onCircle(5, 200));
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([gpxFile('circle.gpx', circle)]);
    await app.home.do.dismissImportSummary();
    await app.trails.do.openTrail(0);
    await expect(app.trail.locators.buttons.startNearest).toHaveText(
      'Start at the nearest cache (50 m away)',
    );

    await app.trail.do.startAtNearestEnd();

    await expect(app.walk.locators.targetCode).toHaveText(nearest.code);
    await expect(app.walk.locators.progress).toHaveText('0/12');
  });
});
