// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  recordOutcome,
  startWalk,
  walkPace,
  walkProgress,
} from '../../lib/walk/walk';
import {
  makeCaches,
  makeTrail,
  renderWithProviders,
} from '../fixtures.test-support';
import { OutcomeButtons } from './OutcomeButtons';
import { WalkSummary } from './WalkSummary';

const SETTLE_MS = 600;
const STARTED = '2026-06-01T10:00:00Z';
const ENDED = '2026-06-01T10:30:00Z';

const button = (name: string) => screen.getByRole('button', { name });
const wait = (milliseconds: number) =>
  act(() => {
    vi.advanceTimersByTime(milliseconds);
  });

beforeEach(() => {
  localStorage.setItem('lang', 'en');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
  vi.useRealTimers();
});

it('logs nothing for the second half of the double tap that brought the buttons up', () => {
  const onRecord = vi.fn();
  const onUndo = vi.fn();
  renderWithProviders(
    <OutcomeButtons canUndo onRecord={onRecord} onUndo={onUndo} />,
  );
  wait(SETTLE_MS - 1);
  fireEvent.click(button('Found'));
  expect(onRecord).not.toHaveBeenCalled();
  wait(1);
  fireEvent.click(button('Found'));
  expect(onRecord.mock.calls).toEqual([['found']]);
});

it("keeps the summary's buttons out of reach for a moment after the last cache", () => {
  const trail = makeTrail({ id: 'walk', caches: makeCaches(1, 'GCWALK') });
  const walk = recordOutcome(
    startWalk(trail, STARTED),
    'GCWALK1',
    'found',
    ENDED,
  );
  renderWithProviders(
    <WalkSummary
      walk={walk}
      caches={trail.caches}
      progress={walkProgress(walk)}
      pace={walkPace(walk, ENDED)}
      canResume={false}
      skippedCount={0}
      canUndo
      onResume={vi.fn()}
      onReopenSkipped={vi.fn()}
      onUndo={vi.fn()}
      onDone={vi.fn()}
    />,
  );
  const outOfReach = () =>
    screen
      .getAllByRole('button')
      .filter((control) => control.closest('[inert]') !== null);
  const buttons = screen.getAllByRole('button');
  const wayBack = screen.getByTestId('walk-way-back');
  expect(buttons).toContain(button('Back to trails'));
  wait(SETTLE_MS - 1);
  expect(outOfReach()).toEqual(buttons);
  expect(wayBack.closest('[inert]')).not.toBeNull();
  expect(
    screen.getByRole('heading', { name: 'Walk complete!' }).closest('[inert]'),
  ).toBeNull();
  wait(1);
  expect(outOfReach()).toEqual([]);
  expect(wayBack.closest('[inert]')).toBeNull();
});
