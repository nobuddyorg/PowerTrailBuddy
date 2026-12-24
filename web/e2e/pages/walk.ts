import {
  expect,
  type Download,
  type Locator,
  type Page,
} from '@playwright/test';

import { initCacheLinks, type CacheLinks } from './cache-links';

interface WalkSummary {
  (): Locator;
  do: {
    askToLeave(): Promise<void>;
    backToTrails(): Promise<void>;
    cancelLeaving(): Promise<void>;
    doubleTapUndo(): Promise<void>;
    exportFieldNotes(): Promise<Download>;
    fetchSkipped(): Promise<void>;
    writeLogText(text: string): Promise<void>;
    resume(): Promise<void>;
  };
  locators: {
    buttons: {
      done: Locator;
      exportNotes: Locator;
      fetchSkipped: Locator;
      resume: Locator;
      undo: Locator;
    };
    /** Asks before a walk whose field notes were not exported ends. */
    leaveDialog: Locator;
    logText: Locator;
    text: Locator;
    title: Locator;
    /** Back to the listed parking or the first cache. */
    wayBack: Locator;
  };
}

interface Walk {
  (): Locator;
  do: {
    dnf(): Promise<void>;
    doubleTapFound(): Promise<void>;
    finish(): Promise<void>;
    found(): Promise<void>;
    reverse(): Promise<void>;
    showHint(): Promise<void>;
    skip(): Promise<void>;
    undo(): Promise<void>;
  };
  locators: {
    buttons: {
      dnf: Locator;
      finish: Locator;
      found: Locator;
      reverse: Locator;
      skip: Locator;
      undo: Locator;
    };
    buttonIcons: Locator;
    /** When the walker is back at the start. */
    back: Locator;
    close: Locator;
    /** Whether that is before sunset. */
    daylight: Locator;
    distance: Locator;
    fix: Locator;
    heading: Locator;
    hint: Locator;
    links: CacheLinks;
    locationMessage: Locator;
    progress: Locator;
    /** The time still to go. */
    remaining: Locator;
    target: Locator;
    targetCode: Locator;
  };
  summary: WalkSummary;
}

function initSummary(page: Page, scope: Locator): WalkSummary {
  const root = scope.getByTestId('walk-summary');
  const locators = {
    buttons: {
      done: root.getByTestId('walk-done'),
      exportNotes: root.getByTestId('export-field-notes'),
      fetchSkipped: root.getByTestId('walk-skipped'),
      resume: root.getByTestId('walk-resume'),
      undo: root.getByTestId('summary-undo'),
    },
    leaveDialog: root.getByTestId('confirm-dialog'),
    logText: root.getByTestId('field-notes-message'),
    text: root.getByTestId('walk-summary-text'),
    title: root.getByTestId('walk-summary-title'),
    wayBack: root.getByTestId('walk-way-back'),
  };
  const interactions = {
    askToLeave: async () => {
      await locators.buttons.done.click();
      await expect(locators.leaveDialog).toBeVisible();
    },
    backToTrails: async () => {
      await locators.buttons.done.click();
      await expect(scope).toBeHidden();
    },
    cancelLeaving: async () => {
      await page.keyboard.press('Escape');
      await expect(locators.leaveDialog).toBeHidden();
    },
    exportFieldNotes: async () => {
      const download = page.waitForEvent('download');
      await locators.buttons.exportNotes.click();
      return download;
    },
    fetchSkipped: async () => {
      await locators.buttons.fetchSkipped.click();
      await expect(scope.getByTestId('walk-target')).toBeVisible();
    },
    writeLogText: async (text: string) => {
      await locators.logText.fill(text);
    },
    resume: async () => {
      await locators.buttons.resume.click();
      await expect(scope.getByTestId('walk-target')).toBeVisible();
    },
    doubleTapUndo: async () => {
      await locators.buttons.undo.dblclick();
      await expect(scope.getByTestId('walk-target')).toBeVisible();
    },
  };
  return Object.assign(() => root, { locators, do: interactions });
}

/** The guided walk, from the first cache to the summary. */
export function initWalk(page: Page): Walk {
  const root = page.getByTestId('walk-view');
  const target = root.getByTestId('walk-target');
  const locators = {
    buttons: {
      dnf: target.getByTestId('walk-dnf'),
      finish: root.getByTestId('walk-finish'),
      found: target.getByTestId('walk-found'),
      reverse: root.getByTestId('walk-reverse'),
      skip: target.getByTestId('walk-skip'),
      undo: target.getByTestId('walk-undo'),
    },
    buttonIcons: target
      .getByTestId(/^walk-(found|dnf|skip|undo)$/)
      .locator('svg'),
    back: root.getByTestId('walk-back'),
    close: target.getByTestId('walk-close'),
    daylight: root.getByTestId('walk-daylight'),
    distance: target.getByTestId('walk-distance'),
    fix: target.getByTestId('walk-fix'),
    heading: target.getByRole('heading', { level: 2 }),
    hint: target.getByTestId('hint'),
    links: initCacheLinks(target),
    locationMessage: target.getByTestId('walk-location'),
    progress: root.getByTestId('walk-progress'),
    remaining: root.getByTestId('walk-remaining'),
    target,
    targetCode: target.getByTestId('walk-target-code'),
  };
  // Each record moves the progress on (or back), which is when the next target is up.
  const changingProgress = async (button: Locator) => {
    const before = await locators.progress.textContent();
    await button.click();
    await expect(locators.progress).not.toHaveText(before!);
  };
  const changingTarget = async (button: Locator) => {
    const before = await locators.targetCode.textContent();
    await button.click();
    await expect(locators.targetCode).not.toHaveText(before!);
  };
  const interactions = {
    dnf: () => changingProgress(locators.buttons.dnf),
    doubleTapFound: async () => {
      const before = await locators.progress.textContent();
      await locators.buttons.found.dblclick();
      await expect(locators.progress).not.toHaveText(before!);
    },
    finish: async () => {
      await locators.buttons.finish.click();
      await expect(root.getByTestId('walk-summary')).toBeVisible();
    },
    found: () => changingProgress(locators.buttons.found),
    reverse: () => changingTarget(locators.buttons.reverse),
    showHint: async () => {
      await target.getByTestId('hint-toggle').click();
      await expect(locators.hint).toBeVisible();
    },
    skip: () => changingProgress(locators.buttons.skip),
    undo: () => changingProgress(locators.buttons.undo),
  };
  return Object.assign(() => root, {
    locators,
    do: interactions,
    summary: initSummary(page, root),
  });
}
