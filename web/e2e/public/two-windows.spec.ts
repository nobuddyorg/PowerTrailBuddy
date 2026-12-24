import { expect, test } from '../fixture';

import { lookAt, placeDevice } from '../helpers';
import { offset, pocketQueryZip, QUICK_TRAIL } from '../pocketQuery';

test.use({ locale: 'en-GB' });

const codes = QUICK_TRAIL.map((cache) => cache.code);

// The installed app and a browser tab, both on the walk in progress.
test.describe('two open windows', () => {
  test('one goes on with the walk where the other left it', async ({
    on,
    page,
    context,
  }) => {
    await placeDevice(context, offset(-200));
    const first = on(page);
    await first.home.do.open();
    await first.emptyState.do.importFiles([await pocketQueryZip()]);
    await first.home.do.dismissImportSummary();
    await first.trails.do.openTrail(0);
    await first.trail.do.startWalk();

    const otherPage = await context.newPage();
    const second = on(otherPage);
    await second.home.do.open();
    await expect(second.walk.locators.targetCode).toHaveText(codes[0]);

    await first.walk.do.found();
    await first.walk.do.dnf();
    await expect(second.walk.locators.targetCode).toHaveText(codes[0]);

    await lookAt(otherPage);
    await expect(second.walk.locators.targetCode).toHaveText(codes[2]);
    await second.walk.do.found();

    await lookAt(page);
    await expect(first.walk.locators.progress).toHaveText('3/11');
    await expect(first.walk.locators.targetCode).toHaveText(codes[3]);

    await first.walk.do.finish();
    await first.walk.summary.do.exportFieldNotes();
    await first.walk.summary.do.backToTrails();
    await lookAt(otherPage);
    await expect(second.walk()).toBeHidden();
  });
});
