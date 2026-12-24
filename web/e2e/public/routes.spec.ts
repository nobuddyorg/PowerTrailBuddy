import { expect, test } from '../fixture';

import { fakeRouter, placeDevice } from '../helpers';
import { offset, pocketQueryZip } from '../pocketQuery';

test.use({ locale: 'en-GB', allowRouter: true });

// A motorway between the long trail's seventh and eighth cache: neither half reaches the ten caches a trail needs.
const MOTORWAY = offset(1040, 2000).longitude;

test.beforeEach(async ({ on, page }) => {
  const app = on(page);
  await app.home.do.open();
  await app.emptyState.do.importFiles([await pocketQueryZip()]);
  await app.home.do.dismissImportSummary();
});

test.describe('walking routes', () => {
  test('ask nothing until turned on, then split a trail at a barrier, and keep what they learnt', async ({
    on,
    page,
  }) => {
    const asked = await fakeRouter(page, { barrierLongitude: MOTORWAY });
    const app = on(page);
    await expect(app.trails.locators.count).toHaveText('2 trails');
    await expect(app.trails.locators.routeStatus).toHaveCount(0);
    expect(asked).toEqual([]);

    await app.settings.do.open();
    await app.settings.do.toggleWalkingRoutes();
    await app.settings.do.close();

    await expect(app.trails.locators.routeStatus).toHaveText(
      'Distances follow real footpaths.',
    );
    await expect(app.trails.locators.count).toHaveText('1 trail');
    await expect(app.trails.locators.routeAttribution).toContainText(
      'FOSSGIS routing',
    );
    expect(asked.length).toBeGreaterThan(0);
    for (const url of asked)
      expect(url).toMatch(
        /^https:\/\/routing\.openstreetmap\.de\/routed-foot\/table\/v1\/foot\//,
      );

    const askedBeforeReload = asked.length;
    await app.home.do.reload();
    await expect(app.trails.locators.routeStatus).toHaveText(
      'Distances follow real footpaths.',
    );
    await expect(app.trails.locators.count).toHaveText('1 trail');
    expect(asked).toHaveLength(askedBeforeReload);

    await app.settings.do.open();
    await app.settings.do.toggleWalkingRoutes();
    await app.settings.do.close();
    await expect(app.trails.locators.count).toHaveText('2 trails');
    await expect(app.trails.locators.routeStatus).toHaveCount(0);
  });

  test('turned off in one window are off in the other at once, unseen', async ({
    on,
    page,
    context,
  }) => {
    const otherPage = await context.newPage();
    for (const each of [page, otherPage])
      await fakeRouter(each, { barrierLongitude: MOTORWAY });
    const [first, second] = [on(page), on(otherPage)];
    await first.settings.do.open();
    await first.settings.do.toggleWalkingRoutes();
    await second.home.do.open();
    await expect(second.trails.locators.routeStatus).toHaveCount(1);

    await first.settings.do.toggleWalkingRoutes();

    await expect(second.trails.locators.routeStatus).toHaveCount(0);
  });

  test('forget what they learnt on Clear all data, and ask the same again after the next import', async ({
    on,
    page,
  }) => {
    const asked = await fakeRouter(page, { barrierLongitude: MOTORWAY });
    const app = on(page);
    await app.settings.do.open();
    await app.settings.do.toggleWalkingRoutes();
    await app.settings.do.close();
    await expect(app.trails.locators.routeStatus).toHaveText(
      'Distances follow real footpaths.',
    );
    const askedBeforeClear = [...asked];
    expect(askedBeforeClear.length).toBeGreaterThan(0);

    await app.data.do.open();
    await app.data.do.clearAll();
    await app.emptyState.do.importFiles([await pocketQueryZip()]);
    await app.home.do.dismissImportSummary();
    await app.settings.do.open();
    await app.settings.do.toggleWalkingRoutes();
    await app.settings.do.close();

    await expect(app.trails.locators.routeStatus).toHaveText(
      'Distances follow real footpaths.',
    );
    await expect(app.trails.locators.count).toHaveText('1 trail');
    expect(asked).toEqual([...askedBeforeClear, ...askedBeforeClear]);
  });

  test("count into a walk's time to go as they do into the trail's", async ({
    on,
    page,
    context,
  }) => {
    await fakeRouter(page, { barrierLongitude: MOTORWAY });
    await placeDevice(context, offset(0));
    const app = on(page);
    const { summary } = app.trails.card(0).locators;
    const estimated = await summary.textContent();
    await app.settings.do.open();
    await app.settings.do.toggleWalkingRoutes();
    await app.settings.do.close();
    await expect(app.trails.locators.routeStatus).toHaveText(
      'Distances follow real footpaths.',
    );
    await expect(summary).not.toHaveText(estimated!);
    const routed = await summary.textContent();

    await app.trails.do.openTrail(0);
    await app.trail.do.startAtNearestEnd();

    await expect(app.walk.locators.distance).toHaveText('0 m');
    const toGo = await app.walk.locators.remaining.textContent();
    expect(routed).toContain(toGo);
    expect(estimated).not.toContain(toGo);
  });

  test('ask nothing more when a cache of a routed trail is marked found', async ({
    on,
    page,
  }) => {
    const asked = await fakeRouter(page, { barrierLongitude: MOTORWAY });
    const app = on(page);
    await app.settings.do.open();
    await app.settings.do.toggleWalkingRoutes();
    await app.settings.do.close();
    await expect(app.trails.locators.routeStatus).toHaveText(
      'Distances follow real footpaths.',
    );
    const askedBeforeFound = asked.length;

    await app.trails.do.search('GCE2B06');
    await app.trails.do.openSearchResult();
    await app.cache.do.markFound();
    await app.cache.do.back();

    await expect(app.trails.card(0).locators.summary).toContainText(
      '10 caches',
    );
    await expect(app.trails.locators.routeStatus).toHaveText(
      'Distances follow real footpaths.',
    );
    expect(asked).toHaveLength(askedBeforeFound);
  });

  test('offer no cache across a barrier as close by', async ({ on, page }) => {
    // Between the long trail's tenth and eleventh cache: ten make a trail, the four left over are 160 m on.
    await fakeRouter(page, { barrierLongitude: offset(1520, 2000).longitude });
    const app = on(page);
    await app.settings.do.open();
    await app.settings.do.toggleWalkingRoutes();
    await app.settings.do.close();
    await expect(app.trails.locators.routeStatus).toHaveText(
      'Distances follow real footpaths.',
    );

    await app.trails.do.openTrail(1);

    await expect(app.trail.locators.rows).toHaveCount(10);
    await expect(app.trail.locators.pickups).toHaveCount(0);
  });

  test('say so when the routing server fails, and keep the estimated trails', async ({
    on,
    page,
  }) => {
    await fakeRouter(page, { barrierLongitude: MOTORWAY, failing: true });
    const app = on(page);
    await app.settings.do.open();
    await app.settings.do.toggleWalkingRoutes();
    await app.settings.do.close();

    await expect(app.trails.locators.routeStatus).toHaveText(
      "Walking routes couldn't be checked; distances are estimated.",
    );
    await expect(app.trails.locators.count).toHaveText('2 trails');
  });

  test('go on by themselves once the connection is back', async ({
    on,
    page,
    context,
  }) => {
    await fakeRouter(page, { barrierLongitude: MOTORWAY, failing: true });
    const app = on(page);
    await app.settings.do.open();
    await app.settings.do.toggleWalkingRoutes();
    await app.settings.do.close();
    await expect(app.trails.locators.routeStatus).toHaveText(
      "Walking routes couldn't be checked; distances are estimated.",
    );

    await context.setOffline(true);
    await expect(app.home.locators.offline).toBeVisible();
    const asked = await fakeRouter(page, { barrierLongitude: MOTORWAY });
    await context.setOffline(false);

    await expect(app.trails.locators.routeStatus).toHaveText(
      'Distances follow real footpaths.',
    );
    await expect(app.trails.locators.count).toHaveText('1 trail');
    expect(asked.length).toBeGreaterThan(0);
  });
});
