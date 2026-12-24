import { screen } from '@testing-library/react';
import { vi } from 'vitest';

import { DEFAULT_TRAIL_SETTINGS } from '../../lib/trails/types';
import { NO_WALKING_DISTANCES } from '../../lib/trails/walkingDistances';
import { recordOutcome, startWalk, type WalkState } from '../../lib/walk/walk';
import type { GeolocationState } from '../../useGeolocation';
import {
  makeCache,
  makeCaches,
  makeTrail,
  renderWithProviders,
} from '../fixtures.test-support';
import { WalkView } from '.';

export const NOW = new Date('2026-06-01T10:30:00Z');
export const STARTED = '2026-06-01T10:00:00Z';
const HINTS = ['Under the root', 'In the hedge', ''];
export const CACHES = makeCaches(3, 'GCWALK').map((cache, index) => ({
  ...cache,
  hint: HINTS[index],
}));
/** An imported cache outside the walk. */
export const OTHER = makeCache({ code: 'GCAWAY', latitude: 47.6 });
const TRAIL = makeTrail({ id: 'walk', caches: CACHES });

export const located = (
  longitude: number,
  movement: { gpsHeading: number; speed: number; fixedAt?: number } = {
    gpsHeading: 0,
    speed: 0,
  },
): GeolocationState => ({
  status: 'located',
  position: { latitude: 47.5, longitude },
  accuracyMeters: 6,
  fixedAt: NOW.getTime(),
  ...movement,
});
/** About a hundred metres west of the first cache. */
export const FAR = located(9.4987);
/** About fifteen metres west of it. */
export const NEAR = located(9.4998);

/** The walk of the three caches with these recorded, oldest first. */
export function walkWith(
  outcomes: [string, 'found' | 'dnf' | 'skipped', string][] = [],
): WalkState {
  return outcomes.reduce(
    (walk, [code, outcome, at]) => recordOutcome(walk, code, outcome, at),
    startWalk(TRAIL, STARTED),
  );
}

/** The walk view in every provider, with each action a spy. */
export function renderWalk(
  overrides: Partial<Parameters<typeof WalkView>[0]> = {},
) {
  const props = {
    walk: walkWith(),
    caches: [...CACHES, OTHER],
    settings: DEFAULT_TRAIL_SETTINGS,
    walkingDistances: NO_WALKING_DISTANCES,
    location: FAR,
    startLocation: vi.fn(),
    showOtherCaches: true,
    onToggleOtherCaches: vi.fn(),
    onRecord: vi.fn(),
    onUndo: vi.fn(),
    onReverse: vi.fn(),
    onHeadFor: vi.fn<(code: string) => () => void>(() => vi.fn()),
    onReopenSkipped: vi.fn(),
    onEnd: vi.fn(),
    ...overrides,
  };
  const view = renderWithProviders(<WalkView {...props} />);
  return {
    ...view,
    props,
    rerenderWith: (next: Partial<typeof props>) =>
      view.rerender(<WalkView {...props} {...next} />),
  };
}

export const button = (name: string | RegExp) =>
  screen.getByRole('button', { name });

/** The value under a label of the live numbers. */
export const figure = (label: string) =>
  screen.getByText(label).nextElementSibling;
