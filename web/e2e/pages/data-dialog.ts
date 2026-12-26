import {
  expect,
  type Download,
  type Locator,
  type Page,
} from '@playwright/test';

import type { FilePayload } from '../pocketQuery';

interface DataDialog {
  (): Locator;
  do: {
    /** Asks to clear everything, leaving the question open. */
    askToClear(): Promise<void>;
    clearAll(): Promise<void>;
    close(): Promise<void>;
    importFiles(files: FilePayload[]): Promise<void>;
    loadFieldNotes(file: FilePayload): Promise<void>;
    open(): Promise<void>;
    removeQuery(query: string): Promise<void>;
    saveFieldNotes(): Promise<Download>;
    showQueryHelp(): Promise<void>;
    startImport(files: FilePayload[]): Promise<void>;
    writeLogText(text: string): Promise<void>;
  };
  locators: {
    buttons: {
      clear: Locator;
      close: Locator;
      saveFieldNotes: Locator;
    };
    clearQuestion: Locator;
    counts: {
      caches: Locator;
      ignored: Locator;
      locallyFound: Locator;
      trails: Locator;
    };
    fieldNotes: {
      /** What is seen of the input. */
      button: Locator;
      input: Locator;
      logText: Locator;
      problem: Locator;
      read: Locator;
    };
    /** What is seen of the input. */
    importButton: Locator;
    importInput: Locator;
    lastImport: Locator;
    links: {
      pocketQueries: Locator;
      uploadDrafts: Locator;
    };
    queries: Locator;
  };
}

/** What is stored on this device: counts, importing more, and clearing it all. */
export function initDataDialog(page: Page): DataDialog {
  const root = page.getByTestId('data-dialog');
  const confirm = page.getByTestId('confirm-dialog');
  const locators = {
    buttons: {
      clear: root.getByTestId('clear-data'),
      close: root.getByTestId('dialog-close').first(),
      saveFieldNotes: root.getByTestId('export-field-notes'),
    },
    clearQuestion: confirm,
    counts: {
      caches: root.getByTestId('data-caches'),
      ignored: root.getByTestId('data-ignored'),
      locallyFound: root.getByTestId('data-locally-found'),
      trails: root.getByTestId('data-trails'),
    },
    fieldNotes: {
      button: root
        .locator('label')
        .filter({ has: page.getByTestId('field-notes-input') }),
      input: root.getByTestId('field-notes-input'),
      logText: root.getByTestId('field-notes-message'),
      problem: root.getByTestId('field-notes-error'),
      read: root.getByTestId('field-notes-read'),
    },
    importButton: root
      .locator('label')
      .filter({ has: page.getByTestId('import-input') }),
    importInput: root.getByTestId('import-input'),
    lastImport: root.getByTestId('last-import'),
    links: {
      pocketQueries: root.getByTestId('pocket-queries-link'),
      uploadDrafts: root.getByTestId('upload-drafts-link'),
    },
    queries: root.getByTestId('stored-query'),
  };
  // The dialog closes as the import starts.
  const startImport = async (files: FilePayload[]) => {
    await locators.importInput.setInputFiles(files);
    await expect(root).toBeHidden();
  };
  const interactions = {
    askToClear: async () => {
      await locators.buttons.clear.click();
      await expect(confirm).toBeVisible();
    },
    // Answers the confirmation too: an action spanning two dialogs belongs to the one that starts it.
    clearAll: async () => {
      await locators.buttons.clear.click();
      await confirm.getByTestId('confirm-accept').click();
      await expect(root).toBeHidden();
      await expect(page.getByTestId('empty-state')).toBeVisible();
    },
    close: async () => {
      await locators.buttons.close.click();
      await expect(root).toBeHidden();
    },
    startImport,
    // The summary is the import's own postcondition.
    importFiles: async (files: FilePayload[]) => {
      await startImport(files);
      await expect(page.getByTestId('import-summary')).toBeVisible();
    },
    // Like clearAll: the confirmation belongs to the action.
    removeQuery: async (query: string) => {
      await locators.queries
        .filter({ hasText: query })
        .getByTestId('remove-query')
        .click();
      await confirm.getByTestId('confirm-accept').click();
      await expect(root).toBeHidden();
    },
    // What the dialog says about the file, a count or a problem, is the load's own postcondition.
    loadFieldNotes: async (file: FilePayload) => {
      await locators.fieldNotes.input.setInputFiles(file);
      await expect(
        locators.fieldNotes.read.or(locators.fieldNotes.problem),
      ).toBeVisible();
    },
    saveFieldNotes: async () => {
      const download = page.waitForEvent('download');
      await locators.buttons.saveFieldNotes.click();
      return download;
    },
    showQueryHelp: async () => {
      await root.getByTestId('query-help').locator('summary').click();
      await expect(locators.links.pocketQueries).toBeVisible();
    },
    writeLogText: async (text: string) => {
      await locators.fieldNotes.logText.fill(text);
    },
    open: async () => {
      await page.getByTestId('open-data').click();
      await expect(root).toBeVisible();
    },
  };
  return Object.assign(() => root, { locators, do: interactions });
}
