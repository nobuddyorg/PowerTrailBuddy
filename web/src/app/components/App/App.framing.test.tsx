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
import { SAMPLE_SOURCES } from '../../lib/geocache/sample';
import { memoryIdb, storeValue } from '../../data/memoryIdb.test-support';
import { makeCaches } from '../fixtures.test-support';
import { mapStub } from '../Map/mapStub.test-support';
import { App } from '.';

vi.mock('idb-keyval', () => import('../../data/memoryIdb.test-support'));
vi.mock('../Map', () => import('../Map/mapStub.test-support'));

const STORED = makeCaches(12, 'GCOLD');
/** A trail in another region, three degrees south of the stored one. */
const IMPORTED = makeCaches(12, 'GCNEW').map((cache) => ({
  ...cache,
  latitude: cache.latitude - 3,
}));

const framedLatitudes = () => [
  ...new Set(
    mapStub.props!.frame!.points.map(({ latitude }) => latitude.toFixed(1)),
  ),
];

function renderApp() {
  render(
    <I18nProvider>
      <App />
    </I18nProvider>,
  );
}

/** The app with the stored caches from `source`, once it shows the trail of an imported file too. */
async function importOver(source: string) {
  storeValue(
    'caches',
    STORED.map((cache) => ({ ...cache, sources: [source] })),
  );
  renderApp();
  await screen.findByTestId('trail-card');
  expect(framedLatitudes()).toEqual(['47.5']);

  fireEvent.click(screen.getByRole('button', { name: 'Your data' }));
  const data = screen.getByTestId('data-dialog');
  fireEvent.change(within(data).getByTestId('import-input'), {
    target: { files: [fileOf(gpxOf(IMPORTED), 'new.gpx')] },
  });
  await screen.findByTestId('import-summary');
  // The trails follow in a deferred render.
  await waitFor(() =>
    expect(
      mapStub.props!.content.markers.some(({ code }) => code === 'GCNEW1'),
    ).toBe(true),
  );
}

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  localStorage.setItem('lang', 'en');
  memoryIdb.reset();
  Object.defineProperty(navigator, 'geolocation', {
    value: { watchPosition: vi.fn(() => 1), clearWatch: vi.fn() },
    configurable: true,
  });
});

describe('the map after an import', () => {
  it("shows the user's own trails where the sample's were", async () => {
    await importOver([...SAMPLE_SOURCES][0]);
    expect(framedLatitudes()).toEqual(['44.5']);
  });

  it('shows the trails of the query before and those of the new one', async () => {
    await importOver('old-query');
    expect(framedLatitudes().sort()).toEqual(['44.5', '47.5']);
  });
});

describe('the map after a query was removed', () => {
  it('shows the trails that are left', async () => {
    storeValue('caches', [
      ...STORED.map((cache) => ({ ...cache, sources: ['old'] })),
      ...IMPORTED.map((cache) => ({ ...cache, sources: ['new'] })),
    ]);
    storeValue('last-import', {
      at: '2026-06-01T10:00:00.000Z',
      cacheCount: 24,
      fileNames: ['both.zip'],
    });
    renderApp();
    await waitFor(() =>
      expect(screen.getAllByTestId('trail-card')).toHaveLength(2),
    );
    expect(framedLatitudes()).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Your data' }));
    fireEvent.click(screen.getByRole('button', { name: /^Remove .*old/ }));
    fireEvent.click(screen.getByTestId('confirm-accept'));
    await waitFor(() => expect(framedLatitudes()).toEqual(['44.5']));
  });
});
