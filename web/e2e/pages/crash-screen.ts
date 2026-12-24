import { expect, type Locator, type Page } from '@playwright/test';

interface CrashScreen {
  (): Locator;
  do: {
    reload(): Promise<void>;
  };
  locators: {
    buttons: {
      reload: Locator;
    };
    title: Locator;
  };
}

/** What replaces the whole app when a view cannot be drawn. */
export function initCrashScreen(page: Page): CrashScreen {
  const root = page.getByTestId('crash-screen');
  const locators = {
    buttons: {
      reload: root.getByTestId('crash-reload'),
    },
    title: root.getByRole('heading', { level: 1 }),
  };
  const interactions = {
    reload: async () => {
      await locators.buttons.reload.click();
      await expect(root).toBeHidden();
    },
  };
  return Object.assign(() => root, { locators, do: interactions });
}
