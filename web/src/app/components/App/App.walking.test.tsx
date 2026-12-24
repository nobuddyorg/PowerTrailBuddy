// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { I18nProvider } from '../../i18n/I18nProvider';
import { findTrails } from '../../lib/trails/findTrails';
import { startWalk } from '../../lib/walk/walk';
import {
  memoryIdb,
  storedValue,
  storeValue,
} from '../../memoryIdb.test-support';
import { makeCaches, makeTrail } from '../fixtures.test-support';
import { App } from '.';

vi.mock('idb-keyval', () => import('../../memoryIdb.test-support'));
vi.mock('../Map', () => import('../Map/mapStub.test-support'));
vi.mock('../../lib/trails/findTrails', { spy: true });

// One trail, still one with a cache or two of it found.
const CACHES = makeCaches(14, 'GCAPP');

function renderApp() {
  render(
    <I18nProvider>
      <App />
    </I18nProvider>,
  );
}

const click = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));

/** The found marks the latest search for trails left out. */
const searchedWithout = () =>
  vi.mocked(findTrails).mock.lastCall?.[1].locallyFound;

beforeEach(() => {
  vi.mocked(findTrails).mockClear();
  localStorage.setItem('lang', 'en');
  memoryIdb.reset();
  storeValue('caches', CACHES);
  Object.defineProperty(navigator, 'geolocation', {
    value: { watchPosition: vi.fn(() => 1), clearWatch: vi.fn() },
    configurable: true,
  });
});

describe('App during a walk', () => {
  it('searches for trails again only at its end, and leaves out what was found on it', async () => {
    renderApp();
    fireEvent.click(await screen.findByTestId('trail-card'));
    click('Start walk');
    await screen.findByTestId('walk-view');
    vi.mocked(findTrails).mockClear();

    click('Found');
    click('Found');
    await waitFor(() => expect(storedValue('locally-found')).toHaveLength(2));
    expect(findTrails).not.toHaveBeenCalled();

    click('Finish');
    click('Back to trails');
    await waitFor(() =>
      expect(screen.getByTestId('trail-card')).toHaveTextContent('12 caches'),
    );
    expect(searchedWithout()?.size).toBe(2);
  });

  it('starts from the stored marks when a walk is resumed', async () => {
    storeValue('locally-found', ['GCAPP1']);
    storeValue('ignored', ['GCAPP2']);
    storeValue(
      'walk',
      startWalk(makeTrail({ caches: CACHES }), '2026-06-01T10:00:00Z'),
    );
    renderApp();
    await screen.findByTestId('walk-view');
    await waitFor(() =>
      expect(searchedWithout()).toEqual(new Set(['GCAPP1', 'GCAPP2'])),
    );
  });
});
