import {
  expect,
  type Download,
  type Locator,
  type Page,
} from '@playwright/test';

import { initCacheLinks, type CacheLinks } from './cache-links';
import { panelOf } from './panel';

interface TrailCacheRow {
  (): Locator;
  do: {
    expand(): Promise<void>;
    /** Marks it found from its expanded row, which then leaves the trail. */
    markFound(): Promise<void>;
    showOnMap(): Promise<void>;
  };
  locators: {
    facts: Locator;
    links: CacheLinks;
    toggle: Locator;
  };
}

interface TrailDetail {
  (): Locator;
  do: {
    /** Adds the cache close by at `index` to the walk. */
    addPickup(index: number): Promise<void>;
    back(): Promise<void>;
    backWithEscape(): Promise<void>;
    exportGpx(): Promise<Download>;
    /** Shows the cache close by at `index` in the panel. */
    openPickup(index: number): Promise<void>;
    reverse(): Promise<void>;
    /** At the nearest cache, on a round trip. */
    startAtNearestEnd(): Promise<void>;
    startWalk(): Promise<void>;
  };
  locators: {
    buttons: {
      back: Locator;
      exportGpx: Locator;
      reverse: Locator;
      startNearest: Locator;
      startWalk: Locator;
    };
    /** When a walk started now gets back, against sunset. */
    daylight: Locator;
    /** When to start to be back before sunset. */
    daylightStart: Locator;
    parking: Locator;
    /** Caches close by, off the trail. */
    pickups: Locator;
    pickupSummary: Locator;
    rows: Locator;
    /** The name the trail's caches share but for their numbers. */
    series: Locator;
    title: Locator;
  };
  /** One stop, by its place in the walking order shown (0 is the first). */
  row(index: number): TrailCacheRow;
}

function initRow(page: Page, root: Locator): TrailCacheRow {
  const locators = {
    facts: root.getByTestId('trail-cache-facts'),
    links: initCacheLinks(root),
    toggle: root.getByTestId('trail-cache-toggle'),
  };
  const interactions = {
    expand: async () => {
      await locators.toggle.click();
      await expect(locators.toggle).toHaveAttribute('aria-expanded', 'true');
    },
    markFound: async () => {
      const code = await locators.facts.textContent();
      await root.getByTestId('mark-found').click();
      await expect(locators.facts).not.toHaveText(code!);
    },
    showOnMap: async () => {
      await root.getByTestId('trail-cache-open').click();
      await expect(panelOf(page).getByTestId('cache-details')).toBeVisible();
    },
  };
  return Object.assign(() => root, { locators, do: interactions });
}

/** One trail in full, opened from the list or the map. */
export function initTrailDetail(page: Page): TrailDetail {
  const root = panelOf(page).getByTestId('trail-detail');
  const locators = {
    buttons: {
      back: root.getByTestId('trail-back'),
      exportGpx: root.getByTestId('export-gpx'),
      reverse: root.getByTestId('reverse-trail'),
      startNearest: root.getByTestId('start-nearest'),
      startWalk: root.getByTestId('start-walk'),
    },
    daylight: root.getByTestId('trail-daylight'),
    daylightStart: root.getByTestId('trail-daylight-start'),
    parking: root.getByTestId('trail-parking'),
    pickups: root.getByTestId('trail-pickup'),
    pickupSummary: root.getByTestId('trail-pickups-summary'),
    rows: root.getByTestId('trail-cache'),
    series: root.getByTestId('trail-series'),
    title: root.getByTestId('trail-detail-title'),
  };
  const walkView = page.getByTestId('walk-view');
  const interactions = {
    addPickup: async (index: number) => {
      const add = locators.pickups.nth(index).getByTestId('trail-pickup-add');
      await add.click();
      await expect(add).toHaveAttribute('aria-pressed', 'true');
    },
    back: async () => {
      await locators.buttons.back.click();
      await expect(root).toBeHidden();
    },
    backWithEscape: async () => {
      await page.keyboard.press('Escape');
      await expect(root).toBeHidden();
    },
    exportGpx: async () => {
      const download = page.waitForEvent('download');
      await locators.buttons.exportGpx.click();
      return download;
    },
    openPickup: async (index: number) => {
      await locators.pickups
        .nth(index)
        .getByTestId('trail-pickup-open')
        .click();
      await expect(panelOf(page).getByTestId('cache-details')).toBeVisible();
    },
    reverse: async () => {
      const pressed =
        await locators.buttons.reverse.getAttribute('aria-pressed');
      await locators.buttons.reverse.click();
      await expect(locators.buttons.reverse).not.toHaveAttribute(
        'aria-pressed',
        pressed!,
      );
    },
    startAtNearestEnd: async () => {
      await locators.buttons.startNearest.click();
      await expect(walkView).toBeVisible();
    },
    startWalk: async () => {
      await locators.buttons.startWalk.click();
      await expect(walkView).toBeVisible();
    },
  };
  const row = (index: number) => initRow(page, locators.rows.nth(index));
  return Object.assign(() => root, { locators, do: interactions, row });
}
