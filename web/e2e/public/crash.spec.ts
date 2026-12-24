import { expect, test } from '../fixture';

import { expectNoSeriousA11yViolations } from '../axe';
import { breakNumberFormatting } from '../helpers';
import { pocketQueryZip } from '../pocketQuery';

test.use({ locale: 'de-DE' });

test.describe('a view that cannot be drawn', () => {
  test('says so in the app language, and a reload finds the data again', async ({
    on,
    context,
  }, testInfo) => {
    // Not the fixture's page: React logs the error caused here, and that page is held to an empty console.
    const page = await context.newPage();
    const app = on(page);
    await app.home.do.open();
    await app.emptyState.do.importFiles([await pocketQueryZip()]);
    await app.home.do.dismissImportSummary();
    await expect(app.trails.locators.cards).toHaveCount(2);

    await breakNumberFormatting(page);
    await app.trails.card(0)().click();

    await expect(app.crash.locators.title).toHaveText(
      'Etwas ist schiefgelaufen',
    );
    await expect(app.home()).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await expectNoSeriousA11yViolations(page, testInfo);

    await app.crash.do.reload();
    await expect(app.trails.locators.cards).toHaveCount(2);
  });
});
