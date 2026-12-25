// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  makeCache,
  makeCaches,
  renderWithProviders,
} from '../fixtures.test-support';
import { DataDialog } from '.';

function renderDialog(
  overrides: Partial<Parameters<typeof DataDialog>[0]> = {},
) {
  const props = {
    caches: makeCaches(812),
    trailCount: 4,
    locallyFoundCount: 3,
    ignoredCount: 1,
    importInfo: {
      at: '2026-05-01T08:00:00Z',
      cacheCount: 812,
      fileNames: ['pq.zip', 'extra.gpx'],
    },
    importing: false,
    onImport: vi.fn(),
    onRemoveQuery: vi.fn(),
    onClear: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  renderWithProviders(<DataDialog {...props} />);
  return props;
}

beforeEach(() => {
  localStorage.setItem('lang', 'en');
});

describe('DataDialog', () => {
  it('counts what is stored and names the last import', () => {
    renderDialog();
    const dialog = screen.getByRole('dialog', { name: 'Your data' });
    for (const [label, value] of [
      ['Imported caches', '812'],
      ['Trails', '4'],
      ['Marked found here', '3'],
      ['Ignored', '1'],
    ]) {
      expect(
        within(dialog).getByText(label).nextElementSibling,
      ).toHaveTextContent(value);
    }
    expect(screen.getByTestId('last-import')).toHaveTextContent('2026');
    expect(screen.getByText('pq.zip, extra.gpx')).toBeInTheDocument();
  });

  it('keeps the drafts upload within reach after a walk', () => {
    renderDialog();
    expect(screen.getByRole('link', { name: 'Upload drafts' })).toHaveAttribute(
      'href',
      'https://www.geocaching.com/my/uploadfieldnotes.aspx',
    );
  });

  it('groups the digits of its counts as the language does', () => {
    renderDialog({ trailCount: 1234 });
    expect(screen.getByTestId('data-trails')).toHaveTextContent('1,234');
  });

  it('leaves out the last import before there was one', () => {
    renderDialog({ importInfo: undefined });
    expect(screen.queryByTestId('last-import')).not.toBeInTheDocument();
  });

  it('imports more files', () => {
    const { onImport } = renderDialog();
    const file = new File(['x'], 'more.zip');
    fireEvent.change(screen.getByLabelText('Import more'), {
      target: { files: [file] },
    });
    expect(onImport).toHaveBeenCalledWith([file]);
  });

  it('explains on request how to get another Pocket Query', () => {
    renderDialog();
    const link = screen.getByText('Open Pocket Queries');
    expect(link).not.toBeVisible();
    fireEvent.click(screen.getByText('How to get a Pocket Query'));
    expect(link).toBeVisible();
    expect(link).toHaveAttribute('href', 'https://www.geocaching.com/pocket/');
  });

  it('shows a running import', () => {
    renderDialog({ importing: true });
    expect(screen.getByLabelText('Importing…')).toBeDisabled();
  });

  it('clears everything only after confirming', () => {
    const { onClear } = renderDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Clear all data' }));
    const confirm = screen.getByRole('alertdialog', {
      name: 'Clear all data?',
    });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(onClear).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear all data' }));
    fireEvent.click(screen.getByTestId('confirm-accept'));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('lists the imported queries and removes one only after confirming', () => {
    const { onRemoveQuery } = renderDialog({
      caches: [
        makeCache({ code: 'GCA', name: 'Old mill', sources: ['26071826'] }),
        makeCache({ code: 'GCB', sources: ['26071826', '26071827'] }),
        makeCache({ code: 'GCC', sources: ['26071826'] }),
      ],
    });
    expect(
      screen.getAllByTestId('stored-query').map((item) => item.textContent),
    ).toEqual([
      '260718263 caches, such as “Old mill”',
      '260718271 cache: “Invented Bench”',
    ]);

    const remove = () =>
      fireEvent.click(screen.getByRole('button', { name: 'Remove 26071826' }));
    remove();
    const confirm = screen.getByRole('alertdialog', {
      name: 'Remove 26071826?',
    });
    // The third cache stays with the other query.
    expect(confirm).toHaveTextContent('2 caches are removed from this device.');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onRemoveQuery).not.toHaveBeenCalled();

    remove();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(onRemoveQuery).toHaveBeenCalledExactlyOnceWith('26071826');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('lists no queries for caches stored before queries were kept', () => {
    renderDialog();
    expect(screen.queryByText('Imported queries')).not.toBeInTheDocument();
  });

  it('closes', () => {
    const { onClose } = renderDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
