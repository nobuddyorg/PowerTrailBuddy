import { expect, test } from '../fixture';

import {
  denyLocation,
  downloadedBytes,
  moveDevice,
  placeDevice,
  setClock,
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
    await expect(walk.summary.locators.wayBack).toContainText(
      /Back to the listed parking\s*\d+\s+m away, to the /,
    );
    await expect(walk.summary.locators.wayBack).toHaveAttribute(
      'href',
      /^geo:/,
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

  test('warns on the way once the walk will end after sunset', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await setClock(page, '2026-06-21T08:00:00Z');
    await app.trail.do.startAtNearestEnd();
    await expect(app.walk.locators.back).toHaveText(/^\d\d:\d\d$/);
    await expect(app.walk.locators.daylight).toContainText(
      'Back before sunset at',
    );

    // A December afternoon: the sun sets there at about 15:25 UTC.
    await setClock(page, '2026-12-04T15:00:00Z');

    await expect(app.walk.locators.daylight).toContainText('after sunset at', {
      timeout: 10_000,
    });
  });

  test('asks before a walk ends without its field notes', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trail.do.startAtNearestEnd();
    await app.walk.do.dnf();
    await app.walk.do.finish();

    await app.walk.summary.do.askToLeave();
    await app.walk.summary.do.cancelLeaving();
    await app.walk.summary.do.exportFieldNotes();
    await app.walk.summary.do.backToTrails();

    await expect(app.trails.locators.count).toHaveText('2 trails');
  });

  test('takes the last find back from the summary', async ({ on, page }) => {
    const app = on(page);
    await app.trail.do.startAtNearestEnd();
    for (let left = codes.length; left > 0; left -= 1) {
      await app.walk.do.found();
    }
    await expect(app.walk.summary.locators.title).toHaveText('Walk complete!');

    // On a phone Found comes up under the finger: a second tap must not log it again.
    await app.walk.summary.do.doubleTapUndo();

    await expect(app.walk.locators.targetCode).toHaveText(codes.at(-1)!);
    await expect(app.walk.locators.progress).toHaveText('10/11');
  });

  test('fetches a skipped cache at the end, from the summary', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trail.do.startAtNearestEnd();
    await app.walk.do.skip();
    for (let left = codes.length - 1; left > 0; left -= 1) {
      await app.walk.do.found();
    }
    await expect(app.walk.summary.locators.text).toContainText(
      '10 of 11 caches found',
    );

    await app.walk.summary.do.fetchSkipped();

    await expect(app.walk.locators.targetCode).toHaveText(codes[0]);
    await expect(app.walk.locators.progress).toHaveText('10/11');
    await app.walk.do.found();
    await expect(app.walk.summary.locators.text).toContainText(
      '11 of 11 caches found',
    );
    await expect(app.walk.summary.locators.buttons.fetchSkipped).toBeHidden();
  });

  test('takes a second tap on Found for a bounce', async ({ on, page }) => {
    const app = on(page);
    await app.trail.do.startAtNearestEnd();

    await app.walk.do.doubleTapFound();
    // Undo takes back all there is: had the bounce logged a cache, one would be left.
    await app.walk.do.undo();

    await expect(app.walk.locators.progress).toHaveText('0/11');
    await expect(app.walk.locators.targetCode).toHaveText(codes[0]);
  });

  test('says how old the position is once no new one comes', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trail.do.startAtNearestEnd();
    await expect(app.walk.locators.fix).toHaveText('±5 m');

    await setClock(page, new Date(Date.now() + 5 * 60_000).toISOString());

    await expect(app.walk.locators.fix).toHaveText('Position 5 min old', {
      timeout: 10_000,
    });
    await expect(app.walk.locators.distance).toHaveText('200 m');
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

  test('shows the walker on the map at the end once asked to, wherever they are', async ({
    on,
    page,
    context,
  }) => {
    const app = on(page);
    await app.trail.do.startWalk();
    await app.walk.do.found();
    await app.walk.do.finish();
    await moveDevice(context, offset(0, -3000));
    await expect(app.walk.summary.locators.wayBack).toContainText('3.0 km');
    // At rest: a fit still under way would take the map back to the whole walk.
    await app.map.settledZoom();
    await expect(app.map.locators.position).not.toBeInViewport();

    await app.map.do.locate();

    await expect(app.map.locators.position).toBeInViewport();
    await expect(app.map.locators.locate).toHaveAttribute(
      'aria-pressed',
      'true',
    );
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

test.describe('walking with a small phone', () => {
  test.use({ viewport: { width: 360, height: 640 } });

  test('keeps the logging buttons and the distance on screen, from cache to cache, and the summary at the end', async ({
    on,
    page,
    context,
  }) => {
    await placeDevice(context, offset(-10));
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([await pocketQueryZip()]);
    await app.home.do.dismissImportSummary();
    await app.trails.do.openTrail(0);
    await app.trail.do.startAtNearestEnd();
    const { buttons, close, distance, heading } = app.walk.locators;
    const inView = [buttons.found, buttons.dnf, buttons.skip, buttons.undo];

    for (const part of [close, distance, ...inView])
      await expect(part).toBeInViewport({ ratio: 1 });
    // On screen is not enough: nor may the pinned buttons lie over them.
    const message = (await close.boundingBox())!;
    const bar = (await buttons.found.boundingBox())!;
    expect(message.y + message.height).toBeLessThan(bar.y);

    await app.walk.do.showHint();
    await app.walk.locators.links.locators.links.cachePage.scrollIntoViewIfNeeded();
    await expect(heading).not.toBeInViewport();
    await app.walk.do.found();

    for (const part of [heading, distance, ...inView])
      await expect(part).toBeInViewport({ ratio: 1 });

    for (let left = codes.length - 1; left > 1; left -= 1) {
      await app.walk.do.found();
    }
    await app.walk.locators.links.locators.links.cachePage.scrollIntoViewIfNeeded();
    await app.walk.do.found();
    const { title } = app.walk.summary.locators;
    await expect(title).toHaveText('Walk complete!');
    await expect(title).toBeInViewport({ ratio: 1 });
  });
});

test.describe('walking to another cache first', () => {
  test.use({ viewport: { width: 360, height: 640 } });

  test('goes to the one tapped on the map, and back on Undo, the buttons in reach', async ({
    on,
    page,
    context,
  }) => {
    await placeDevice(context, offset(-200));
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([await pocketQueryZip()]);
    await app.home.do.dismissImportSummary();
    await app.trails.do.openTrail(0);
    await app.trail.do.startAtNearestEnd();
    await expect(app.walk.locators.distance).toHaveText('200 m');

    // The second cache, 60 m on from the first; the third is under the map's buttons.
    await app.map.do.tapBeyondTarget(0.3);

    await expect(app.walk.locators.targetCode).toHaveText(codes[1]);
    await expect(app.toast()).toContainText('Next: E2E GCE2B stop 02');
    const toast = (await app.toast().boundingBox())!;
    const bar = (await app.walk.locators.buttons.found.boundingBox())!;
    expect(toast.y + toast.height).toBeLessThan(bar.y);

    await app.toast.do.undo();
    await expect(app.walk.locators.targetCode).toHaveText(codes[0]);
  });
});

test.describe('walking with a small phone in German', () => {
  test.use({ viewport: { width: 360, height: 640 }, locale: 'de-DE' });

  test('leaves room for every icon beside the longer labels', async ({
    on,
    page,
    context,
  }) => {
    await placeDevice(context, offset(-200));
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([await pocketQueryZip()]);
    await app.trails.do.openTrail(0);
    await app.trail.do.startAtNearestEnd();

    await expect(app.walk.locators.buttons.skip).toHaveText('Überspringen');
    await expect(app.walk.locators.buttonIcons).toHaveCount(4);
    for (const icon of await app.walk.locators.buttonIcons.all()) {
      const { width, height } = (await icon.boundingBox())!;
      expect(width).toBeCloseTo(height);
    }
  });
});

test.describe('walking with a phone held sideways', () => {
  test.use({ viewport: { width: 740, height: 360 } });

  test('scrolls a control the keyboard reaches fully into view', async ({
    on,
    page,
    context,
  }) => {
    await placeDevice(context, offset(-200));
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([await pocketQueryZip()]);
    await app.home.do.dismissImportSummary();
    await app.trails.do.openTrail(0);
    await app.trail.do.startAtNearestEnd();
    const { finish, found, skip } = app.walk.locators.buttons;

    for (const control of [found, skip, finish]) {
      await control.focus();
      await expect(control).toBeInViewport({ ratio: 1 });
    }
  });

  test('keeps the map buttons on the map, clear of Finish', async ({
    on,
    page,
    context,
  }) => {
    await placeDevice(context, offset(-200));
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([await pocketQueryZip()]);
    await app.home.do.dismissImportSummary();
    await app.trails.do.openTrail(0);
    await app.trail.do.startAtNearestEnd();

    const map = (await app.map().boundingBox())!;
    for (const control of [
      app.map.locators.locate,
      app.map.locators.otherCaches,
    ]) {
      const button = (await control.boundingBox())!;
      expect(button.y + button.height).toBeLessThanOrEqual(map.y + map.height);
      // A trial click passes only when nothing lies over it, as the zoom buttons could.
      await control.click({ trial: true });
    }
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
