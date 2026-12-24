import { expect, test } from '../fixture';

import {
  hasCloseWatchers,
  NEEDS_CLOSE_WATCHERS,
  pressSystemBack,
} from '../helpers';
import { pocketQueryZip } from '../pocketQuery';

test.use({ locale: 'en-GB' });

test.beforeEach(async ({ on, page }) => {
  const app = on(page);
  await app.home.do.open();
  test.skip(!(await hasCloseWatchers(page)), NEEDS_CLOSE_WATCHERS);
  await app.emptyState.do.importFiles([await pocketQueryZip()]);
  await app.home.do.dismissImportSummary();
  await app.trails.do.openTrail(0);
});

test.describe("the phone's Back", () => {
  test('goes from a cache to its trail to the list, inside the app', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.trail.do.reverse();
    await app.trail.row(0).do.expand();
    await app.trail.row(0).do.showOnMap();

    await pressSystemBack(page);
    await expect(app.trail()).toBeVisible();
    await expect(app.trail.locators.buttons.reverse).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await pressSystemBack(page);
    await expect(app.trail()).toBeHidden();
    await expect(app.trails.locators.cards).toHaveCount(2);

    // Nothing of the views left behind catches the Back of the next one.
    await app.trails.do.openTrail(1);
    await pressSystemBack(page);
    await expect(app.trails.locators.cards).toHaveCount(2);
  });

  test('closes one dialog at a time, and then the trail under them', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.data.do.open();
    await app.data.do.askToClear();

    await pressSystemBack(page);
    await expect(app.data.locators.clearQuestion).toBeHidden();
    await expect(app.data()).toBeVisible();
    await pressSystemBack(page);
    await expect(app.data()).toBeHidden();
    await expect(app.trail()).toBeVisible();
    await pressSystemBack(page);
    await expect(app.trail()).toBeHidden();
    await expect(app.trails.locators.cards).toHaveCount(2);
  });

  test('passes over a dialog already closed by its button', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.settings.do.open();
    await app.settings.do.close();

    await pressSystemBack(page);
    await expect(app.trail()).toBeHidden();
  });
});

test.describe('Escape on a keyboard', () => {
  test('closes only the dialog over a trail, then the trail', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.settings.do.open();
    await app.settings.do.dismissWithEscape();
    await expect(app.trail()).toBeVisible();

    await app.trail.do.backWithEscape();
    await expect(app.trails.locators.cards).toHaveCount(2);
  });

  test("hands focus back to the trail's card", async ({ on, page }) => {
    const app = on(page);
    await app.trail.do.backWithEscape();
    await expect(app.trails.card(0)()).toBeFocused();
  });
});
