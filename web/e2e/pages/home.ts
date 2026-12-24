import { expect, type Locator, type Page } from '@playwright/test';

interface Home {
  (): Locator;
  do: {
    open(path?: string): Promise<void>;
    reload(): Promise<void>;
    reloadFromTitle(): Promise<void>;
    dismissImportSummary(): Promise<void>;
  };
  locators: {
    buttons: {
      data: Locator;
      settings: Locator;
    };
    errorNotice: Locator;
    homeLink: Locator;
    importProgress: Locator;
    importSummary: Locator;
    removedCaches: Locator;
    skippedCaches: Locator;
    refusedFiles: Locator;
    offline: Locator;
    title: Locator;
  };
}

/** The app shell: the header over every screen, and the notices under it. */
export function initHome(page: Page): Home {
  const root = page.getByTestId('home');
  const screens = root
    .getByTestId('empty-state')
    .or(root.getByTestId('side-panel'))
    .or(root.getByTestId('bottom-sheet'))
    .or(root.getByTestId('walk-view'));
  const map = root.getByTestId('map');
  const locators = {
    buttons: {
      data: root.getByTestId('open-data'),
      settings: root.getByTestId('open-settings'),
    },
    errorNotice: root.getByTestId('error-notice'),
    homeLink: root.getByTestId('home-link'),
    importProgress: root.getByTestId('import-progress'),
    importSummary: root.getByTestId('import-summary'),
    removedCaches: root.getByTestId('import-removed'),
    skippedCaches: root.getByTestId('import-skipped'),
    refusedFiles: root.getByTestId('import-file'),
    offline: root.getByTestId('offline'),
    title: root.getByTestId('home-title'),
  };
  // A reload aborts what the map still loads (Leaflet, then its tiles), and Firefox logs each answer the worker lost; networkidle, reached at the first load, no longer waits.
  const mapAtRest = async () => {
    if ((await map.count()) === 0) return;
    await expect(
      map.locator('.leaflet-tile-pane .leaflet-layer'),
    ).toBeAttached();
    await expect
      .poll(() =>
        map
          .locator('img.leaflet-tile')
          .evaluateAll((tiles) =>
            tiles.every((tile) => (tile as HTMLImageElement).complete),
          ),
      )
      .toBe(true);
  };
  const interactions = {
    // Done once stored data has loaded and one of the three screens has replaced the loading status.
    open: async (path = '') => {
      await page.goto(path, { waitUntil: 'networkidle' });
      await screens.first().waitFor();
    },
    reload: async () => {
      await mapAtRest();
      await page.reload({ waitUntil: 'networkidle' });
      await screens.first().waitFor();
    },
    reloadFromTitle: async () => {
      await mapAtRest();
      await Promise.all([page.waitForEvent('load'), locators.homeLink.click()]);
      await screens.first().waitFor();
    },
    dismissImportSummary: async () => {
      await root.getByTestId('import-summary-dismiss').click();
      await expect(locators.importSummary).toBeHidden();
    },
  };
  return Object.assign(() => root, { locators, do: interactions });
}
