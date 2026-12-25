// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  button,
  CACHES,
  located,
  NOW,
  renderWalk,
  walkWith,
} from './walkView.test-support';

vi.mock('../Map', () => import('../Map/mapStub.test-support'));

const FOUND_FIRST = walkWith([['GCWALK1', 'found', '2026-06-01T10:10:00Z']]);
const link = () => screen.queryByTestId('walk-way-back');

/** The summary of a walk finished early, after its first cache unless told otherwise. */
function finishEarly(overrides: Parameters<typeof renderWalk>[0] = {}) {
  const view = renderWalk({ walk: FOUND_FIRST, ...overrides });
  fireEvent.click(button('Finish'));
  return view;
}

beforeEach(() => {
  localStorage.setItem('lang', 'en');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('leads from the end of a walk back to its first cache, with distance and direction', () => {
  const { rerenderWith } = finishEarly({ location: located(9.51) });
  expect(link()).toHaveTextContent(
    /^Back to the start \(first cache\)750\s+m away, to the west$/,
  );
  expect(link()).toHaveAttribute(
    'href',
    'geo:47.500000,9.500000?q=47.500000,9.500000(Start%20of%20the%20walk)',
  );
  expect(link()!.closest('[aria-live], [role="status"]')).toBeNull();
  rerenderWith({ location: located(9.505) });
  expect(link()).toHaveTextContent(/380\s+m away/);
});

it('gives the coordinates while there is no position', () => {
  finishEarly({ location: { status: 'waiting' } });
  expect(link()).toHaveTextContent(
    'Back to the start (first cache)N 47° 30.000′ E 009° 30.000′',
  );
});

it('leads to the parking listed near the start instead, in Apple Maps on an iPhone', () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('iPhone');
  const [first, ...rest] = CACHES;
  const parking = { latitude: 47.499, longitude: 9.5 };
  finishEarly({
    caches: [first, ...rest.map((cache) => ({ ...cache, parking }))],
  });
  expect(link()).toHaveTextContent('Back to the listed parking');
  expect(link()).toHaveAttribute(
    'href',
    'https://maps.apple.com/?ll=47.499000,9.500000&q=Parking%20at%20the%20start',
  );
});

it('leads to where the walk began, not to a cache fetched later or the first still imported', () => {
  const [first, second] = CACHES;
  const walk = { ...FOUND_FIRST, codes: ['GCWALK2', 'GCWALK1', 'GCWALK3'] };
  const toFirst = /^geo:47\.500000,9\.500000\?/;
  const { unmount } = finishEarly({ walk: { ...walk, start: first } });
  expect(link()?.getAttribute('href')).toMatch(toFirst);
  unmount();
  finishEarly({ walk: { ...FOUND_FIRST, start: first }, caches: [second] });
  expect(link()?.getAttribute('href')).toMatch(toFirst);
});

it('leads there too once every cache skipped is open again', () => {
  finishEarly({ walk: { ...walkWith(), start: CACHES[2] } });
  expect(link()).toHaveAttribute(
    'href',
    expect.stringContaining(`,${CACHES[2].longitude.toFixed(6)}?`),
  );
});

it('is not there for a walker who is, or who never got to a cache', () => {
  // About 23 m from the first cache, then 38 m.
  const { rerenderWith, unmount } = finishEarly({ location: located(9.4997) });
  expect(link()).not.toBeInTheDocument();
  rerenderWith({ location: located(9.4995) });
  expect(link()).toBeInTheDocument();
  unmount();

  finishEarly({ walk: walkWith() });
  expect(link()).not.toBeInTheDocument();
});

it('is not there once none of the caches is imported any more', () => {
  renderWalk({ walk: FOUND_FIRST, caches: [] });
  expect(screen.getByTestId('walk-summary')).toBeInTheDocument();
  expect(link()).not.toBeInTheDocument();
});
