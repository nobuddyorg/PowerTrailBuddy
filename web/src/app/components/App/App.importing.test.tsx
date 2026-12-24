// @vitest-environment jsdom
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { I18nProvider } from '../../i18n/I18nProvider';
import { fileOf, gpxOf } from '../../lib/geocache/gpx.test-support';
import { startWalk } from '../../lib/walk/walk';
import {
  memoryIdb,
  storedValue,
  storeValue,
} from '../../data/memoryIdb.test-support';
import { makeCaches, makeTrail } from '../fixtures.test-support';
import { App } from '.';

vi.mock('idb-keyval', () => import('../../data/memoryIdb.test-support'));
vi.mock('../Map', () => import('../Map/mapStub.test-support'));
const shared = vi.hoisted(() => ({ files: [] as File[] }));
vi.mock('../../data/sharedFiles', () => ({
  takeSharedFiles: () => Promise.resolve(shared.files),
}));

const CACHES = makeCaches(12, 'GCAPP');

/** A file whose bytes arrive only once `release` is called, as a large one's do after a while. */
function heldFile(name = 'more.gpx') {
  const file = fileOf(gpxOf(makeCaches(2, 'GCNEW')), name);
  const bytes = file.arrayBuffer();
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  Object.defineProperty(file, 'arrayBuffer', {
    value: () => held.then(() => bytes),
  });
  return { file, release: () => release() };
}

function renderApp() {
  render(
    <I18nProvider>
      <App />
    </I18nProvider>,
  );
}

const progress = () => screen.queryByTestId('import-progress');

function importFromDataPanel(file: File) {
  fireEvent.click(screen.getByRole('button', { name: 'Your data' }));
  const data = screen.getByTestId('data-dialog');
  fireEvent.change(within(data).getByTestId('import-input'), {
    target: { files: [file] },
  });
}

/** Accepts the share the app was opened with. */
async function acceptShare() {
  const dialog = await screen.findByRole('alertdialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Import' }));
}

beforeEach(() => {
  shared.files = [];
  window.history.replaceState(null, '', '/');
  localStorage.setItem('lang', 'en');
  memoryIdb.reset();
  Object.defineProperty(navigator, 'geolocation', {
    value: { watchPosition: vi.fn(() => 1), clearWatch: vi.fn() },
    configurable: true,
  });
});

describe('App after an import the disk had no room for', () => {
  it('shows it, but keeps no record of it as the last import', async () => {
    storeValue('caches', CACHES);
    memoryIdb.refusedName = 'caches';
    renderApp();
    await screen.findByTestId('trail-card');
    importFromDataPanel(fileOf(gpxOf(makeCaches(2, 'GCNEW')), 'more.gpx'));

    await screen.findByTestId('import-summary');
    expect(screen.getByTestId('cache-count')).toHaveTextContent('14 caches');
    expect(storedValue('last-import')).toBeUndefined();
  });
});

describe('App while an import runs', () => {
  it('says so over the trails, in a status region that was there before', async () => {
    storeValue('caches', CACHES);
    renderApp();
    await screen.findByTestId('trail-card');
    const status = screen.getByTestId('import-status');
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toBeEmptyDOMElement();

    const { file, release } = heldFile();
    importFromDataPanel(file);
    expect(progress()).toHaveTextContent('Importing…');
    expect(status).toContainElement(progress());

    release();
    expect(await screen.findByTestId('import-summary')).toBeInTheDocument();
    expect(status).toContainElement(screen.getByTestId('import-summary'));
    expect(progress()).not.toBeInTheDocument();
  });

  it('puts the summary of the import before away meanwhile', async () => {
    storeValue('caches', CACHES);
    renderApp();
    await screen.findByTestId('trail-card');
    importFromDataPanel(fileOf(gpxOf(CACHES), 'first.gpx'));
    await screen.findByTestId('import-summary');

    const { file, release } = heldFile();
    importFromDataPanel(file);
    expect(screen.queryByTestId('import-summary')).not.toBeInTheDocument();
    release();
    expect(await screen.findByTestId('import-summary')).toHaveTextContent(
      'Imported 2 caches from 1 file.',
    );
  });

  it('says so for an accepted share, during a walk too', async () => {
    const { file, release } = heldFile('shared.gpx');
    shared.files = [file];
    window.history.replaceState(null, '', '/?shared=1');
    storeValue(
      'walk',
      startWalk(makeTrail({ caches: CACHES }), '2026-06-01T10:00:00Z'),
    );
    renderApp();
    await screen.findByTestId('walk-view');
    await acceptShare();
    expect(progress()).toHaveTextContent('Importing…');
    release();
    expect(await screen.findByTestId('import-summary')).toBeInTheDocument();
    expect(progress()).not.toBeInTheDocument();
  });

  it('leaves it to the button of the first screen before anything is imported', async () => {
    const { file, release } = heldFile();
    renderApp();
    fireEvent.change(await screen.findByTestId('import-input'), {
      target: { files: [file] },
    });
    expect(screen.getByText('Importing…')).toBeInTheDocument();
    expect(progress()).not.toBeInTheDocument();
    release();
    expect(await screen.findByTestId('import-summary')).toBeInTheDocument();
  });
});

describe('App with a query removed', () => {
  it('closes the data panel and shows what is left', async () => {
    storeValue('caches', [
      ...CACHES.map((cache) => ({ ...cache, sources: ['old'] })),
      ...makeCaches(2, 'GCKEPT').map((cache) => ({
        ...cache,
        sources: ['kept'],
      })),
    ]);
    renderApp();
    await screen.findByTestId('trail-card');
    fireEvent.click(screen.getByRole('button', { name: 'Your data' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove old' }));
    fireEvent.click(screen.getByTestId('confirm-accept'));

    expect(screen.queryByTestId('data-dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('2 caches imported')).toBeInTheDocument();
    // The trails follow in a deferred render.
    await waitFor(() =>
      expect(screen.queryByTestId('trail-card')).not.toBeInTheDocument(),
    );
  });
});
