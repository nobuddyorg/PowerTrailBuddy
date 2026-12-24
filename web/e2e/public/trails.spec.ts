import { devices } from '@playwright/test';

import { expect, test } from '../fixture';

import {
  collectTileLevels,
  collectTileResponses,
  denyLocation,
  downloadedBytes,
  failMapTiles,
  placeDevice,
  setClock,
} from '../helpers';
import {
  DNF_STREAK_CACHE,
  MAINTENANCE_CACHE,
  offset,
  pocketQueryZip,
  QUICK_TRAIL,
  QUICK_TRAIL_PARKING,
} from '../pocketQuery';

test.use({ locale: 'en-GB' });

test.beforeEach(async ({ on, page }) => {
  const app = on(page);
  await app.home.do.open();
  await app.emptyState.do.importFiles([await pocketQueryZip()]);
  await app.home.do.dismissImportSummary();
});

test.describe('the trail list', () => {
  test('sorts by size and by length as asked', async ({ on, page }) => {
    const trails = on(page).trails;

    await trails.do.sortBy('caches');
    await expect(trails.card(0).locators.summary).toContainText('14 caches');
    await expect(trails.card(0).locators.name).toHaveText('Trail #2');

    await trails.do.sortBy('shortest');
    await expect(trails.card(0).locators.summary).toContainText('11 caches');
  });

  test('filters out the trails longer than 5 km', async ({ on, page }) => {
    const trails = on(page).trails;

    await trails.do.toggleFilter('short');
    await expect(trails.locators.cards).toHaveCount(1);
    await expect(trails.card(0).locators.summary).toContainText('11 caches');

    await trails.do.toggleFilter('short');
    await expect(trails.locators.cards).toHaveCount(2);
  });

  test('measures each trail from the user, once the position is known', async ({
    on,
    page,
    context,
  }) => {
    // 9 km south of the quick trail, so the long one, 2 km further north, is out of reach.
    await placeDevice(context, offset(0, -9000));
    await on(page).home.do.reload();
    const trails = on(page).trails;
    await expect(trails.card(1).locators.distance).toHaveText('11.0 km away');

    await trails.do.sortBy('nearest');
    await expect(trails.card(0).locators.distance).toHaveText('9.0 km away');
    await trails.do.toggleFilter('near');
    await expect(trails.locators.cards).toHaveCount(1);
  });

  test('asks for the position when "near me" needs it', async ({
    on,
    page,
    context,
  }) => {
    await placeDevice(context, offset(0, -9000));
    const trails = on(page).trails;

    await trails.do.toggleFilter('near');

    await expect(trails.locators.count).toHaveText('1 of 2 trails');
    await expect(trails.card(0).locators.distance).toHaveText('9.0 km away');
    await expect(trails.locators.positionNotice).toBeEmpty();
  });

  test('says why "near me" has no effect when location is blocked', async ({
    on,
    page,
    context,
  }) => {
    await denyLocation(context);
    const trails = on(page).trails;

    await trails.do.toggleFilter('near');

    await expect(trails.locators.positionNotice).toContainText(
      'Location access is blocked',
    );
    await expect(trails.locators.cards).toHaveCount(2);
  });

  test('keeps the keyboard on the time when none fits it', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.settings.do.open();
    // Searching this long, not even half of the 14 caches fits an hour.
    await app.settings.do.change({ minCaches: '14', minutesPerCache: '8' });
    await app.settings.do.apply();
    await app.trails.locators.inputs.time.focus();

    await app.trails.do.chooseTime(60);
    await expect(app.trails.locators.count).toHaveText('0 trails');
    await expect(app.trails.locators.inputs.time).toBeFocused();

    await app.trails.do.chooseTime('any');
    await expect(app.trails.locators.count).toHaveText('1 trail');
    await expect(app.trails.locators.inputs.time).toBeFocused();
  });

  test('cuts the trails to the time the user has', async ({ on, page }) => {
    const trails = on(page).trails;
    await expect(trails.locators.cards).toHaveCount(2);

    // The long trail takes about 2 hours; in an hour and a half only 10 of its 14 caches fit.
    await trails.do.chooseTime(90);
    await expect(trails.locators.cards).toHaveCount(2);
    await expect(trails.card(1).locators.summary).toContainText('10 caches');

    // In an hour no walk of it holds the 10 caches a trail needs, so it is offered in two pieces; the quick trail's 56 minutes still fit.
    await trails.do.chooseTime(60);
    await expect(trails.locators.cards).toHaveCount(3);
    await expect(trails.card(0).locators.summary).toContainText('11 caches');
    await expect(trails.card(1).locators.summary).toContainText('7 caches');
    await expect(trails.card(2).locators.summary).toContainText('7 caches');

    await trails.do.chooseTime('any');
    await expect(trails.card(1).locators.summary).toContainText('14 caches');
  });

  test('warns when a walk started now ends after dark', async ({
    on,
    page,
  }) => {
    const app = on(page);
    // A December afternoon: the sun sets there at about 15:25 UTC.
    await setClock(page, '2026-12-04T15:00:00Z');
    await app.home.do.reload();
    await expect(app.trails.card(0).locators.dark).toHaveText('After dark');
    await app.trails.do.openTrail(0);
    await expect(app.trail.locators.daylight).toContainText('after sunset at');
  });

  test('says when a walk started in daylight gets back', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await setClock(page, '2026-06-21T08:00:00Z');
    await app.home.do.reload();
    await expect(app.trails.card(0).locators.dark).toBeHidden();
    await app.trails.do.openTrail(0);
    await expect(app.trail.locators.daylight).toContainText('before sunset at');
  });

  test('finds a cache by its code', async ({ on, page }) => {
    const app = on(page);

    await app.trails.do.search('gce2b05');
    await expect(app.trails.locators.searchResults).toHaveCount(1);
    await app.trails.do.openSearchResult();

    await expect(app.cache.locators.code).toHaveText('GCE2B05');
    await app.cache.do.openTrail();
    await expect(app.trail.locators.title).toHaveText('Trail #1');
  });
});

test.describe('a trail', () => {
  test('lists its caches in walking order, either way round', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trails.do.openTrail(0);
    await expect(app.trail.locators.rows).toHaveCount(QUICK_TRAIL.length);
    const first = await app.trail.row(0).locators.facts.textContent();
    const last = await app.trail.row(10).locators.facts.textContent();

    await app.trail.do.reverse();

    await expect(app.trail.row(0).locators.facts).toHaveText(last!);
    await expect(app.trail.row(10).locators.facts).toHaveText(first!);
  });

  test('is drawn on the map, from tiles that never leave the machine', async ({
    on,
    page,
  }) => {
    const tiles = collectTileResponses(page);
    const app = on(page);
    await expect(app.map.locators.badges).toHaveCount(2);

    await app.trails.do.openTrail(0);

    await expect(app.map.locators.tiles.first()).toBeVisible();
    await expect.poll(() => tiles.length).toBeGreaterThan(0);
    expect(tiles.filter((tile) => tile.fromNetwork)).toEqual([]);
  });

  test('leads to its parking with a navigation link', async ({ on, page }) => {
    const app = on(page);
    await app.trails.do.openTrail(0);

    const { latitude, longitude } = QUICK_TRAIL_PARKING;
    const pair = `${latitude.toFixed(6)},${longitude.toFixed(6)}`;
    await expect(app.trail.locators.parking).toHaveAttribute(
      'href',
      `geo:${pair}?q=${pair}(Parking%2C%20trail%20%231)`,
    );
  });

  test('exports itself as a GPX file for a navigation app', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trails.do.openTrail(0);

    const download = await app.trail.do.exportGpx();

    expect(download.suggestedFilename()).toBe('powertrail-GCE2B01-11.gpx');
    const gpx = (await downloadedBytes(download)).toString('utf8');
    expect(gpx).toContain('<gpx');
    expect(gpx).toContain('<name>PKE2B01</name>');
    const routeCodes = [...gpx.matchAll(/<rtept[^>]*><name>(\w+)<\/name>/g)];
    expect(routeCodes.map((match) => match[1]).sort()).toEqual(
      QUICK_TRAIL.map((cache) => cache.code),
    );
    await expect(app.toast()).toHaveText(/GPX file saved/);
  });
});

test.describe('on an Apple device', () => {
  test.use({ userAgent: devices['iPhone 15'].userAgent });

  test('navigates with Apple Maps, as an iPhone opens no geo: link', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trails.do.openTrail(0);
    const parking = QUICK_TRAIL_PARKING;
    await expect(app.trail.locators.parking).toHaveAttribute(
      'href',
      `https://maps.apple.com/?ll=${parking.latitude.toFixed(6)},${parking.longitude.toFixed(6)}&q=Parking%2C%20trail%20%231`,
    );

    await app.trail.do.back();
    await app.trails.do.search('GCE2B01');
    await app.trails.do.openSearchResult();

    const cache = QUICK_TRAIL[0];
    await expect(
      app.cache.locators.links.locators.links.navigate,
    ).toHaveAttribute(
      'href',
      `https://maps.apple.com/?ll=${cache.latitude.toFixed(6)},${cache.longitude.toFixed(6)}&q=${encodeURIComponent(`${cache.code} ${cache.name}`)}`,
    );
  });
});

test.describe('a cache', () => {
  test('links to its listing, a navigation app and walking directions', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trails.do.openTrail(0);
    const row = app.trail.row(0);
    await row.do.expand();
    const code = (await row.locators.facts.textContent())!.split(' ')[0];
    const cache = QUICK_TRAIL.find((each) => each.code === code)!;
    const pair = `${cache.latitude.toFixed(6)},${cache.longitude.toFixed(6)}`;

    await row.do.showOnMap();

    const links = app.cache.locators.links.locators.links;
    await expect(links.cachePage).toHaveAttribute(
      'href',
      `https://coord.info/${code}`,
    );
    await expect(links.navigate).toHaveAttribute(
      'href',
      `geo:${pair}?q=${pair}(${encodeURIComponent(`${code} ${cache.name}`)})`,
    );
    await expect(links.directions).toHaveAttribute(
      'href',
      `https://www.google.com/maps/dir/?api=1&destination=${pair}&travelmode=walking`,
    );
  });

  test('copies its coordinates the way geocachers write them', async ({
    on,
    page,
    context,
    browserName,
  }) => {
    // Chromium asks for the permission; Firefox allows a write from a click without one.
    if (browserName === 'chromium') {
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    }
    const app = on(page);
    await app.trails.do.search('GCE2B01');
    await app.trails.do.openSearchResult();

    await app.cache.locators.links.do.copyCoordinates();

    await expect(app.toast()).toHaveText(
      'Copied: N 50° 18.000′ E 008° 54.000′',
    );
  });

  test('marked found, it leaves its trail', async ({ on, page }) => {
    const app = on(page);
    await app.trails.do.search('GCE2B06');
    await app.trails.do.openSearchResult();

    await app.cache.do.markFound();
    await app.cache.do.back();

    await expect(app.trails.card(0).locators.summary).toContainText(
      '10 caches',
    );
  });

  test('ignored, it leaves its trail too', async ({ on, page }) => {
    const app = on(page);
    await app.trails.do.search('GCE2B06');
    await app.trails.do.openSearchResult();

    await app.cache.do.ignore();
    await app.cache.do.back();

    await expect(app.trails.card(0).locators.summary).toContainText(
      '10 caches',
    );
  });
});

test.describe('a cache in no trail', () => {
  test('says which setting leaves it out, and opens the settings', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trails.do.search('GCE2D01');
    await app.trails.do.openSearchResult();

    await expect(app.cache.locators.leftOutReasons).toHaveText([
      'Difficulty 4 is above your limit of 2.',
    ]);
    await expect(app.cache.locators.buttons.startWalkHere).toBeHidden();
    await app.cache.do.openSettingsFromReasons();
  });
});

test.describe('changing your mind about a cache', () => {
  test('a find marked by mistake is undone from its toast', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trails.do.search('GCE2B06');
    await app.trails.do.openSearchResult();
    await app.cache.do.markFound();
    await expect(app.toast()).toHaveText(/GCE2B06 marked as found/);

    await app.toast.do.undo();
    await app.cache.do.back();

    await expect(app.trails.card(0).locators.summary).toContainText(
      '11 caches',
    );
  });

  test('an ignored cache is listed in the settings and can come back', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trails.do.search('GCE2B06');
    await app.trails.do.openSearchResult();
    await app.cache.do.ignore();
    await app.cache.do.back();

    await app.settings.do.open();
    await expect(app.settings.locators.ignoredCaches).toHaveText([/GCE2B06/]);
    await app.settings.do.unignore('GCE2B06');
    // The focused row is gone, and focus with it; Escape still reaches the dialog.
    await app.settings.do.dismissWithEscape();

    await expect(app.trails.card(0).locators.summary).toContainText(
      '11 caches',
    );
  });

  test('every find marked here is forgotten at once from the settings', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trails.do.search('GCE2B06');
    await app.trails.do.openSearchResult();
    await app.cache.do.markFound();
    await app.cache.do.back();

    await app.settings.do.open();
    await app.settings.do.forgetLocallyFound();
    // The button that opened the confirmation is disabled now; Escape still reaches the dialog.
    await app.settings.do.dismissWithEscape();

    await expect(app.trails.card(0).locators.summary).toContainText(
      '11 caches',
    );
  });
});

test.describe('the header', () => {
  test('its logo and name reload the app, keeping the data', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trails.do.openTrail();

    await app.home.do.reloadFromTitle();

    await expect(app.trail.locators.title).toBeHidden();
    await expect(app.trails.locators.cards).toHaveCount(2);
  });
});

test.describe('the map', () => {
  // OpenStreetMap's servers are volunteer-run: a start view loaded and dropped at once is a screenful nobody sees.
  test('opens on the trails, asking for no tile of another view', async ({
    on,
    page,
  }) => {
    const app = on(page);
    const levels = collectTileLevels(page);

    await app.home.do.reload();
    await expect(app.map.locators.loadedTiles.first()).toBeVisible();

    expect(new Set(levels).size).toBe(1);
  });

  test("a trail's badge opens that trail", async ({ on, page }) => {
    const app = on(page);
    await expect(app.map.locators.badges).toHaveCount(2);

    await app.map.do.openTrailByBadge(0);

    await expect(app.trail.locators.rows).not.toHaveCount(0);
  });

  test('without tiles, the trails and the walk still work', async ({
    on,
    page,
  }) => {
    await failMapTiles(page);
    const app = on(page);
    await app.home.do.reload();

    await app.trails.do.openTrail(0);
    await app.trail.do.startWalk();

    await expect(app.walk.locators.progress).toHaveText('0/11');
  });

  test('keeps the hint hidden until asked', async ({ on, page }) => {
    const app = on(page);
    await app.trails.do.search('GCE2B01');
    await app.trails.do.openSearchResult();
    await expect(app.cache.locators.hint).toBeHidden();

    await app.cache.do.showHint();

    await expect(app.cache.locators.hint).toHaveText(
      'Under the synthetic stone',
    );
  });
});

test.describe('the locate button', () => {
  test('shows the position and follows it', async ({ on, page, context }) => {
    await placeDevice(context, offset(100, -50));
    const app = on(page);

    await app.map.do.locate();

    await expect(app.map.locators.locate).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(app.map.locators.position).toBeVisible();
  });

  test('says why when location is blocked', async ({ on, page, context }) => {
    await denyLocation(context);
    const app = on(page);

    await app.map.do.locate();

    await expect(app.toast()).toContainText('Location access is blocked');
  });
});

test.describe('doubtful caches', () => {
  test('a trail counts the ones with recent DNFs or asking for maintenance', async ({
    on,
    page,
  }) => {
    const app = on(page);

    await expect(app.trails.card(0).locators.health).toHaveText(
      '1 with recent DNFs · 1 needs maintenance',
    );
    await expect(app.trails.card(1).locators.health).toBeHidden();
  });

  test('a cache with two DNFs in a row says so, with its latest logs', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trails.do.search(DNF_STREAK_CACHE.code);
    await app.trails.do.openSearchResult();

    await expect(app.cache.locators.health).toHaveText('Recent DNFs');
    await expect(app.cache.locators.recentLogs).toHaveCount(3);
    await expect(app.cache.locators.recentLogs.first()).toContainText(
      "Didn't find it",
    );
  });

  test('a cache asking for maintenance says so', async ({ on, page }) => {
    const app = on(page);
    await app.trails.do.search(MAINTENANCE_CACHE.code);
    await app.trails.do.openSearchResult();

    await expect(app.cache.locators.health).toHaveText('Needs maintenance');
    await expect(app.cache.locators.recentLogs.first()).toContainText(
      'Needs maintenance',
    );
  });

  test('a healthy cache shows no warning', async ({ on, page }) => {
    const app = on(page);
    await app.trails.do.search(QUICK_TRAIL[0].code);
    await app.trails.do.openSearchResult();

    await expect(app.cache.locators.recentLogs).toHaveCount(1);
    await expect(app.cache.locators.health).toBeHidden();
  });
});
