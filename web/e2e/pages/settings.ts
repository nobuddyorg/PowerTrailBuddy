import { expect, type Locator, type Page } from '@playwright/test';

type SettingField =
  | 'maxDifficulty'
  | 'maxTerrain'
  | 'maxGapMeters'
  | 'minCaches'
  | 'maxWalkKilometers'
  | 'maxReturnMeters'
  | 'walkingSpeedKmh'
  | 'minutesPerCache'
  | 'detourFactor';

type Preset = 'standard' | 'classic' | 'relaxed';

type Language = 'de' | 'en';

interface Settings {
  (): Locator;
  do: {
    apply(): Promise<void>;
    change(values: Partial<Record<SettingField, string>>): Promise<void>;
    choosePreset(preset: Preset): Promise<void>;
    close(): Promise<void>;
    dismissWithEscape(): Promise<void>;
    forgetLocallyFound(): Promise<void>;
    install(): Promise<void>;
    open(): Promise<void>;
    unignore(code: string): Promise<void>;
    toggleCacheType(type: string): Promise<void>;
    toggleLoopsOnly(): Promise<void>;
    toggleWalkingRoutes(): Promise<void>;
    resetToDefaults(): Promise<void>;
    switchLanguage(language: Language): Promise<void>;
  };
  locators: {
    loopsOnly: Locator;
    walkingRoutes: Locator;
    buttons: {
      apply: Locator;
      close: Locator;
      install: Locator;
      language(language: Language): Locator;
      preset(preset: Preset): Locator;
      reset: Locator;
    };
    cacheType(type: string): Locator;
    /** How to add the app to the Home Screen; only in a tab on an iPhone or iPad. */
    homeScreenHint: Locator;
    ignoredCaches: Locator;
    legalLink: Locator;
    field(name: SettingField): Locator;
  };
}

/** The settings dialog, opened from the header: the trail settings, the language and installing. */
export function initSettings(page: Page): Settings {
  const root = page.getByTestId('settings-dialog');
  const locators = {
    buttons: {
      apply: root.getByTestId('settings-apply'),
      close: root.getByTestId('dialog-close'),
      install: root.getByTestId('install-app'),
      language: (language: Language) =>
        root.getByTestId(`language-${language}`),
      preset: (preset: Preset) => root.getByTestId(`preset-${preset}`),
      reset: root.getByTestId('settings-reset'),
    },
    cacheType: (type: string) => root.getByTestId(`cache-type-${type}`),
    homeScreenHint: root.getByTestId('home-screen-hint'),
    ignoredCaches: root.getByTestId('ignored-cache'),
    legalLink: root.getByTestId('legal-link'),
    field: (name: SettingField) => root.getByTestId(`setting-${name}`),
    loopsOnly: root.getByTestId('setting-loopsOnly'),
    walkingRoutes: root.getByTestId('walking-routes'),
  };
  const interactions = {
    apply: async () => {
      await locators.buttons.apply.click();
      await expect(root).toBeHidden();
    },
    change: async (values: Partial<Record<SettingField, string>>) => {
      for (const [name, value] of Object.entries(values)) {
        await locators.field(name as SettingField).fill(value);
      }
    },
    choosePreset: async (preset: Preset) => {
      await locators.buttons.preset(preset).click();
      await expect(locators.buttons.preset(preset)).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    },
    dismissWithEscape: async () => {
      await page.keyboard.press('Escape');
      await expect(root).toBeHidden();
    },
    close: async () => {
      await locators.buttons.close.click();
      await expect(root).toBeHidden();
    },
    forgetLocallyFound: async () => {
      const button = root.getByTestId('reset-locally-found');
      await button.click();
      // Answers the confirmation too, as the action that starts it.
      await root.getByTestId('confirm-accept').click();
      await expect(button).toBeDisabled();
    },
    install: async () => {
      await locators.buttons.install.click();
      await expect(locators.buttons.install).toBeHidden();
    },
    unignore: async (code: string) => {
      const row = locators.ignoredCaches.filter({ hasText: code });
      await row.getByTestId('unignore').click();
      await expect(row).toHaveCount(0);
    },
    open: async () => {
      await page.getByTestId('open-settings').click();
      await expect(root).toBeVisible();
    },
    toggleCacheType: async (type: string) => {
      await locators.cacheType(type).click();
    },
    toggleLoopsOnly: async () => {
      const checked = await locators.loopsOnly.isChecked();
      await locators.loopsOnly.click();
      await expect(locators.loopsOnly).toBeChecked({ checked: !checked });
    },
    toggleWalkingRoutes: async () => {
      const checked = await locators.walkingRoutes.isChecked();
      await locators.walkingRoutes.click();
      await expect(locators.walkingRoutes).toBeChecked({ checked: !checked });
    },
    resetToDefaults: async () => {
      await locators.buttons.reset.click();
    },
    switchLanguage: async (language: Language) => {
      await locators.buttons.language(language).click();
      await expect(page.locator('html')).toHaveAttribute('lang', language);
    },
  };
  return Object.assign(() => root, { locators, do: interactions });
}
