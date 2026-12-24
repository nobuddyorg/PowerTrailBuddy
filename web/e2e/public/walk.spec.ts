import { expect, test } from '../fixture';

import {
  denyLocation,
  downloadedBytes,
  moveDevice,
  placeDevice,
} from '../helpers';
import { offset, pocketQueryZip, QUICK_TRAIL } from '../pocketQuery';

test.use({ locale: 'en-GB' });

const codes = QUICK_TRAIL.map((cache) => cache.code);

test.describe('walking a trail', () => {
  test.beforeEach(async ({ on, page, context }) => {
    // 200 m west of the quick trail's western end.
    await placeDevice(context, offset(-200));
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([await pocketQueryZip()]);
    await app.home.do.dismissImportSummary();
    await app.trails.do.openTrail(0);
  });

  test('fetches a cache close by on the way, once added', async ({
    on,
    page,
  }) => {
    const app = on(page);
    // The hard one, 80 m south of the trail, is too difficult for the default settings.
    await expect(app.trail.locators.pickups).toHaveCount(1);
    await expect(app.trail.locators.pickups).toContainText('E2E hard one');
    await app.trail.do.addPickup(0);
    await expect(app.trail.locators.pickupSummary).toContainText('1 added');

    await app.trail.do.startWalk();
    const walk = app.walk;
    for (const code of codes.slice(0, 4)) {
      await expect(walk.locators.targetCode).toHaveText(code);
      await walk.do.found();
    }
    // Fetched from the fourth trail cache, the one nearest to it.
    await expect(walk.locators.targetCode).toHaveText('GCE2D01');
    await expect(walk.locators.progress).toHaveText('4/12');
  });

  test('guides from the nearest end, cache by cache, to the summary', async ({
    on,
    page,
    context,
  }) => {
    const app = on(page);
    await app.trail.do.startAtNearestEnd();
    const walk = app.walk;
    await expect(walk.locators.targetCode).toHaveText(codes[0]);
    await expect(walk.locators.distance).toHaveText('200 m');

    await moveDevice(context, offset(-10));
    await expect(walk.locators.close).toBeVisible();
    await walk.do.showHint();

    await walk.do.found();
    await expect(walk.locators.progress).toHaveText('1/11');
    await expect(walk.locators.targetCode).toHaveText(codes[1]);
    await expect(walk.locators.close).toBeHidden();
    await expect(walk.locators.hint).toBeHidden();

    await walk.do.dnf();
    await walk.do.skip();
    await expect(walk.locators.progress).toHaveText('3/11');
    await expect(walk.locators.targetCode).toHaveText(codes[3]);

    await walk.do.undo();
    await expect(walk.locators.progress).toHaveText('2/11');
    await expect(walk.locators.targetCode).toHaveText(codes[2]);

    await app.home.do.reload();
    await expect(walk.locators.progress).toHaveText('2/11');
    await expect(walk.locators.targetCode).toHaveText(codes[2]);

    await walk.do.finish();
    await expect(walk.summary.locators.title).toHaveText('Walk finished early');
    await walk.summary.do.resume();

    for (let left = codes.length - 2; left > 0; left -= 1) {
      await walk.do.found();
    }
    await expect(walk.summary.locators.title).toHaveText('Walk complete!');
    await expect(walk.summary.locators.text).toContainText(
      '10 of 11 caches found',
    );

    await walk.summary.do.writeLogText('TFTC, "great" trail');
    const notes = await walk.summary.do.exportFieldNotes();
    expect(notes.suggestedFilename()).toBe('geocache_visits.txt');
    const bytes = await downloadedBytes(notes);
    // UTF-16LE with a byte order mark, as Geocaching.com's drafts upload reads it.
    expect([...bytes.subarray(0, 2)]).toEqual([0xff, 0xfe]);
    const lines = bytes.subarray(2).toString('utf16le').split('\r\n');
    expect(lines.at(-1)).toBe('');
    const logged = lines.slice(0, -1).map((line) => line.split(','));
    expect(logged.map(([code]) => code)).toEqual(codes);
    expect(logged.map(([, , type]) => type)).toEqual([
      'Found it',
      "Didn't find it",
      ...Array<string>(9).fill('Found it'),
    ]);
    expect(
      lines
        .slice(0, -1)
        .every((line) => line.endsWith(`,"TFTC, 'great' trail"`)),
    ).toBe(true);
    expect(logged[0][1]).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\dZ$/);

    await walk.summary.do.backToTrails();
    // Ten of its caches are found now, so the quick trail is gone.
    await expect(app.trails.locators.count).toHaveText('1 trail');
  });

  test('takes the last find back from the summary', async ({ on, page }) => {
    const app = on(page);
    await app.trail.do.startAtNearestEnd();
    for (let left = codes.length; left > 0; left -= 1) {
      await app.walk.do.found();
    }
    await expect(app.walk.summary.locators.title).toHaveText('Walk complete!');

    await app.walk.summary.do.undo();

    await expect(app.walk.locators.targetCode).toHaveText(codes.at(-1)!);
    await expect(app.walk.locators.progress).toHaveText('10/11');
  });

  test('turns the rest of the walk around', async ({ on, page }) => {
    const app = on(page);
    await app.trail.do.startAtNearestEnd();
    await app.walk.do.found();

    await app.walk.do.reverse();

    await expect(app.walk.locators.targetCode).toHaveText(codes.at(-1)!);
    await expect(app.walk.locators.progress).toHaveText('1/11');
  });

  test('shows on the map which way the rest goes, also once turned around', async ({
    on,
    page,
    context,
  }) => {
    const app = on(page);
    await app.trail.do.startAtNearestEnd();
    await moveDevice(context, offset(5));
    await expect(app.walk.locators.close).toBeVisible();
    // Off following, so the map stays near enough to tell the caches apart.
    await app.map.do.zoomOut();
    const eastwards = (direction: number) => direction === 0;
    const westwards = (direction: number) => direction === 180;

    const before = await app.map.arrowDirections();
    expect(before.length).toBeGreaterThan(0);
    expect(before.every(eastwards)).toBe(true);
    await app.walk.do.reverse();

    const after = await app.map.arrowDirections();
    expect(after).toHaveLength(before.length);
    expect(after.every(westwards)).toBe(true);
  });

  test('a zoom by hand stops following, and outlasts the next position', async ({
    on,
    page,
    context,
  }) => {
    const app = on(page);
    await app.trail.do.startAtNearestEnd();
    await expect(app.map.locators.locate).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await app.map.do.zoomOut();

    await expect(app.map.locators.locate).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    const zoomed = await app.map.settledZoom();
    await moveDevice(context, offset(-100));
    await expect(app.walk.locators.distance).toHaveText('100 m');
    expect(await app.map.settledZoom()).toBe(zoomed);

    await app.walk.do.found();
    await expect(app.walk.locators.progress).toHaveText('1/11');
    expect(await app.map.settledZoom()).toBe(zoomed);
  });

  test('keeps close on the walker and the next cache when one is done or the walk goes on, with no new position', async ({
    on,
    page,
    context,
  }) => {
    const app = on(page);
    await app.trail.do.startAtNearestEnd();
    await moveDevice(context, offset(5));
    await expect(app.walk.locators.close).toBeVisible();

    // Standing at the first cache, 60 m from the second.
    await app.walk.do.skip();

    await expect(app.walk.locators.targetCode).toHaveText(codes[1]);
    // The whole walk fits the map at level 16 at the closest.
    expect(await app.map.settledZoom()).toBeGreaterThanOrEqual(17);

    await app.walk.do.finish();
    expect(await app.map.settledZoom()).toBeLessThan(17);
    await app.walk.summary.do.resume();
    expect(await app.map.settledZoom()).toBeGreaterThanOrEqual(17);
  });

  test.describe('on a phone held sideways', () => {
    test.use({ viewport: { width: 860, height: 360 } });

    test('keeps close on the walker and the next cache too', async ({
      on,
      page,
      context,
    }) => {
      const app = on(page);
      await app.trail.do.startAtNearestEnd();

      await moveDevice(context, offset(0, 40));

      await expect(app.walk.locators.distance).toHaveText('40 m');
      expect(await app.map.settledZoom()).toBeGreaterThanOrEqual(16);
    });
  });

  test('can start at any cache of the trail', async ({ on, page }) => {
    const app = on(page);
    await app.trail.do.back();
    await app.trails.do.search(codes[4]);
    await app.trails.do.openSearchResult();

    await app.cache.do.startWalkHere();

    await expect(app.walk.locators.targetCode).toHaveText(codes[4]);
    await expect(app.walk.locators.progress).toHaveText('0/11');
  });

  test('can start from the other end of the trail', async ({ on, page }) => {
    const app = on(page);
    const first = await app.trail.row(0).locators.facts.textContent();
    await app.trail.do.reverse();
    await app.trail.do.startWalk();

    await expect(app.walk.locators.targetCode).not.toHaveText(
      first!.split(' ')[0],
    );
    await expect(
      app.walk.locators.links.locators.links.cachePage,
    ).toBeVisible();
  });
});

test.describe('walking without the location permission', () => {
  test('still guides, and says why there is no distance', async ({
    on,
    page,
    context,
  }) => {
    await denyLocation(context);
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([await pocketQueryZip()]);
    await app.trails.do.openTrail(0);

    await app.trail.do.startWalk();

    await expect(app.walk.locators.locationMessage).toHaveText(
      /Location access is blocked/,
    );
    await app.walk.do.found();
    await expect(app.walk.locators.progress).toHaveText('1/11');
  });

  // What the blocked message tells the user to do: allow it in the site settings, with no reload.
  test('picks the position up once location is allowed', async ({
    on,
    page,
    context,
  }) => {
    await denyLocation(context);
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([await pocketQueryZip()]);
    await app.trails.do.openTrail(0);
    await app.trail.do.startWalk();
    await expect(app.walk.locators.locationMessage).toHaveText(
      /Location access is blocked/,
    );

    await placeDevice(context, offset(-200));

    await expect(app.walk.locators.locationMessage).toBeHidden();
    await expect(app.walk.locators.distance).toBeVisible();
  });
});
