import { expect, type Locator, type Page } from '@playwright/test';

import { panelOf } from './panel';

type TrailSort = 'rate' | 'caches' | 'nearest' | 'shortest';
type TrailFilter = 'short' | 'near';
type TimeBudget = 'any' | 60 | 90 | 120 | 180 | 240;

interface TrailCard {
  (): Locator;
  locators: {
    /** "After dark": the walk, started now in daylight, ends after sunset. */
    dark: Locator;
    distance: Locator;
    health: Locator;
    name: Locator;
    /** The name the trail's caches share but for their numbers. */
    series: Locator;
    summary: Locator;
  };
}

interface TrailList {
  (): Locator;
  do: {
    chooseTime(budget: TimeBudget): Promise<void>;
    openSearchResult(index?: number): Promise<void>;
    openSettings(): Promise<void>;
    openTrail(index?: number): Promise<void>;
    search(term: string): Promise<void>;
    sortBy(sort: TrailSort): Promise<void>;
    toggleFilter(filter: TrailFilter): Promise<void>;
  };
  locators: {
    buttons: {
      filter(filter: TrailFilter): Locator;
      openSettings: Locator;
    };
    cacheCount: Locator;
    cards: Locator;
    count: Locator;
    /** Why the list is empty, when it is. */
    empty: Locator;
    /** How far the walking-route check has got; absent while it is off. */
    routeStatus: Locator;
    routeAttribution: Locator;
    /** Why "nearest" or "near me" has no effect yet. */
    positionNotice: Locator;
    inputs: {
      search: Locator;
      sort: Locator;
      time: Locator;
    };
    searchResults: Locator;
  };
  /** One card, by its place in the list as shown (0 is the top). */
  card(index: number): TrailCard;
}

function initCard(root: Locator): TrailCard {
  const locators = {
    dark: root.getByTestId('trail-dark'),
    distance: root.getByTestId('trail-distance'),
    health: root.getByTestId('trail-health'),
    name: root.getByTestId('trail-card-name'),
    series: root.getByTestId('trail-card-series'),
    summary: root.getByTestId('trail-card-summary'),
  };
  return Object.assign(() => root, { locators });
}

/** The panel's first view: imported caches, the search, and the ranked trails. */
export function initTrailList(page: Page): TrailList {
  const panel = panelOf(page);
  const root = panel.getByTestId('trail-list');
  const locators = {
    buttons: {
      filter: (filter: TrailFilter) =>
        root.getByTestId(`trail-filter-${filter}`),
      openSettings: root.getByTestId('trails-open-settings'),
    },
    cacheCount: panel.getByTestId('cache-count'),
    cards: root.getByTestId('trail-card'),
    count: root.getByTestId('trail-count'),
    empty: root.getByTestId('trails-empty'),
    routeStatus: panel.getByTestId('route-status-text'),
    routeAttribution: panel.getByTestId('route-status'),
    positionNotice: root.getByTestId('trail-location'),
    inputs: {
      search: panel.getByRole('searchbox'),
      sort: root.getByTestId('trail-sort'),
      time: root.getByTestId('trail-time'),
    },
    searchResults: panel.getByTestId('search-result'),
  };
  const interactions = {
    chooseTime: async (budget: TimeBudget) => {
      await locators.inputs.time.selectOption(String(budget));
      await expect(locators.inputs.time).toHaveValue(String(budget));
    },
    openSearchResult: async (index = 0) => {
      await locators.searchResults.nth(index).click();
      await expect(panel.getByTestId('cache-details')).toBeVisible();
    },
    openSettings: async () => {
      await locators.buttons.openSettings.click();
      await expect(page.getByTestId('settings-dialog')).toBeVisible();
    },
    openTrail: async (index = 0) => {
      await locators.cards.nth(index).click();
      await expect(panel.getByTestId('trail-detail')).toBeVisible();
    },
    search: async (term: string) => {
      await locators.inputs.search.fill(term);
    },
    sortBy: async (sort: TrailSort) => {
      await locators.inputs.sort.selectOption(sort);
      await expect(locators.inputs.sort).toHaveValue(sort);
    },
    toggleFilter: async (filter: TrailFilter) => {
      const button = locators.buttons.filter(filter);
      const pressed = await button.getAttribute('aria-pressed');
      await button.click();
      await expect(button).not.toHaveAttribute('aria-pressed', pressed!);
    },
  };
  const card = (index: number) => initCard(locators.cards.nth(index));
  return Object.assign(() => root, { locators, do: interactions, card });
}
