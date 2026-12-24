// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { formatClockTime } from '../../lib/format/dates';
import { sunDay } from '../../lib/ui-logic/daylight';
import {
  button,
  CACHES,
  figure,
  NOW,
  renderWalk,
} from './walkView.test-support';

vi.mock('../Map', () => import('../Map/mapStub.test-support'));

// No position: 300 m there and back and three searches of 3 min.
const TO_GO_MS = 20.7 * 60_000;
const WALK = { location: { status: 'waiting' } } as const;

const clock = (atMs: number) =>
  formatClockTime(atMs, {
    locale: 'en',
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
function sunsetMs(): number {
  const sun = sunDay(NOW.getTime(), CACHES[0]);
  if (sun.kind !== 'rises') throw new Error('The sun rises and sets here.');
  return sun.sunsetMs;
}
const line = () => screen.queryByTestId('walk-daylight');

beforeEach(() => {
  localStorage.setItem('lang', 'en');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

it('says when the walker is back, and that it is before sunset', () => {
  renderWalk(WALK);
  expect(figure('To go')).toHaveTextContent(/^21\s+min$/);
  expect(figure('Back around')).toHaveTextContent(
    clock(NOW.getTime() + TO_GO_MS),
  );
  expect(line()).toHaveTextContent(
    `Back before sunset at ${clock(sunsetMs())}.`,
  );
  expect(line()).toHaveAttribute('data-late', 'false');
});

it('warns while there is still light once the way back runs past sunset', () => {
  const now = sunsetMs() - 10 * 60_000;
  vi.setSystemTime(now);
  renderWalk(WALK);
  expect(line()).toHaveTextContent(
    `Back around ${clock(now + TO_GO_MS)}, after sunset at ${clock(sunsetMs())}. Finish early or have a light ready.`,
  );
  expect(line()).toHaveAttribute('data-late', 'true');
});

it('is not read out at every tick', () => {
  renderWalk(WALK);
  expect(line()!.closest('[aria-live], [role="status"]')).toBeNull();
});

it('gives only the time back on a walk in the dark', () => {
  vi.setSystemTime(sunsetMs() + 60_000);
  renderWalk(WALK);
  expect(line()).not.toBeInTheDocument();
  expect(figure('Back around')).toBeInTheDocument();
});

it('says neither once the walk is over', () => {
  renderWalk(WALK);
  fireEvent.click(button('Finish'));
  expect(line()).not.toBeInTheDocument();
  expect(screen.queryByText('Back around')).not.toBeInTheDocument();
});

it('says when the walker is back from now, not from when the walk was paused', () => {
  renderWalk(WALK);
  fireEvent.click(button('Finish'));
  const resumedAt = NOW.getTime() + 60 * 60_000;
  vi.setSystemTime(resumedAt);
  fireEvent.click(button('Resume walk'));
  expect(figure('Back around')).toHaveTextContent(clock(resumedAt + TO_GO_MS));
});
