import { expect, test } from '../fixture';

import { desktopHeights, expectInOneRow } from '../helpers';
import { LONG_TRAIL, pocketQueryZip } from '../pocketQuery';

test.use({ locale: 'en-GB' });

test.beforeEach(async ({ on, page }) => {
  const app = on(page);
  await app.home.do.open();
  await app.emptyState.do.importFiles([await pocketQueryZip()]);
  await app.home.do.dismissImportSummary();
});

test.describe('the trail settings', () => {
  test('a larger minimum hides the smaller trail, and stays set', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.settings.do.open();
    await app.settings.do.change({ minCaches: '12' });
    await app.settings.do.apply();

    await expect(app.trails.locators.count).toHaveText('1 trail');
    await expect(app.trails.card(0).locators.summary).toContainText(
      '14 caches',
    );

    await app.home.do.reload();
    await expect(app.trails.locators.count).toHaveText('1 trail');
    await app.settings.do.open();
    await expect(app.settings.locators.field('minCaches')).toHaveValue('12');
  });

  test('another cache type joins the trail it lies on', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.settings.do.open();
    await app.settings.do.toggleCacheType('mystery');
    await app.settings.do.apply();

    await expect(app.trails.card(1).locators.summary).toContainText(
      '15 caches',
    );
  });

  test('a strict preset can leave no trail, and the list leads back', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.settings.do.open();
    await app.settings.do.choosePreset('classic');
    await app.settings.do.apply();
    await expect(app.trails.locators.count).toHaveText('0 trails');

    await app.trails.do.openSettings();
    await app.settings.do.resetToDefaults();
    await expect(app.settings.locators.field('minCaches')).toHaveValue('10');
    await app.settings.do.apply();
    await expect(app.trails.locators.count).toHaveText('2 trails');
  });

  test('round trips only keeps the trails that end near their start, and stays set', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.settings.do.open();
    await app.settings.do.toggleLoopsOnly();
    await app.settings.do.apply();
    await expect(app.trails.locators.count).toHaveText('2 trails');

    // Out along the road on every other cache, and back on the ones passed.
    await app.trails.do.openTrail(1);
    await expect(app.trail.locators.rows).toHaveCount(LONG_TRAIL.length);
    await expect(app.trail.row(0)()).toContainText(LONG_TRAIL[0].name);
    await expect(app.trail.row(1)()).toContainText(LONG_TRAIL[2].name);
    await expect(app.trail.row(LONG_TRAIL.length - 1)()).toContainText(
      LONG_TRAIL[1].name,
    );
    await app.trail.do.back();

    await app.settings.do.open();
    await app.settings.do.change({ maxReturnMeters: '10' });
    await app.settings.do.apply();
    await expect(app.trails.locators.count).toHaveText('0 trails');

    await app.home.do.reload();
    await expect(app.trails.locators.count).toHaveText('0 trails');
    await app.settings.do.open();
    await expect(app.settings.locators.loopsOnly).toBeChecked();
    await expect(app.settings.locators.field('maxReturnMeters')).toHaveValue(
      '10',
    );
  });

  test('reads a grouped number the way its own limits are written', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.settings.do.open();
    await app.settings.do.change({ maxReturnMeters: '10,000' });
    await app.settings.do.apply();

    await app.settings.do.open();
    await expect(app.settings.locators.field('maxReturnMeters')).toHaveValue(
      '10000',
    );
  });

  test('links the legal notice, named in the chosen language', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.settings.do.open();
    await expect(app.settings.locators.legalLink).toHaveText('Legal notice');
    await expect(app.settings.locators.legalLink).toHaveAttribute(
      'href',
      'https://nobuddy.org/about',
    );
    await app.settings.do.switchLanguage('de');
    await expect(app.settings.locators.legalLink).toHaveText('Impressum');
  });

  test('cancelling changes nothing', async ({ on, page }) => {
    const app = on(page);
    await app.settings.do.open();
    await app.settings.do.change({ minCaches: '12' });
    await app.settings.do.close();

    await expect(app.trails.locators.count).toHaveText('2 trails');
  });

  test('Escape cancels too, and hands focus back to the settings button', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.settings.do.open();
    await app.settings.do.change({ minCaches: '12' });
    await app.settings.do.dismissWithEscape();

    await expect(app.trails.locators.count).toHaveText('2 trails');
    await expect(app.home.locators.buttons.settings).toBeFocused();
  });

  for (const language of ['de', 'en'] as const) {
    test(`fit a desktop window in line and without scrolling: ${language}`, async ({
      on,
      page,
      isMobile,
    }) => {
      const app = on(page);
      await app.settings.do.open();
      await app.settings.do.switchLanguage(language);

      const { buttons, field, legalLink } = app.settings.locators;
      for (const height of desktopHeights(isMobile)) {
        await page.setViewportSize({ width: 1366, height });
        for (const control of [
          buttons.preset('standard'),
          field('detourFactor'),
          buttons.apply,
          legalLink,
        ])
          await expect(control).toBeInViewport({ ratio: 1 });
      }

      // An error under one field must not move the one beside it.
      await app.settings.do.change({ maxGapMeters: 'abc' });
      for (const row of [
        [field('maxGapMeters'), field('minCaches')],
        [field('maxWalkKilometers'), field('maxReturnMeters')],
        [buttons.preset('standard'), buttons.language(language)],
        [buttons.reset, buttons.apply],
      ])
        await expectInOneRow(row);
    });
  }

  test('fills the whole screen on a phone', async ({ on, page, isMobile }) => {
    test.skip(!isMobile, 'a sheet over the app on a wider screen');
    const app = on(page);
    await app.settings.do.open();

    expect(await app.settings().boundingBox()).toEqual({
      x: 0,
      y: 0,
      ...page.viewportSize(),
    });
  });
});
