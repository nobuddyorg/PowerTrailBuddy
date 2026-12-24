import { vi } from 'vitest';

import { NO_WALKING_DISTANCES } from '../../lib/trails/walkingDistances';
import { makeApp, renderWithProviders } from '../fixtures.test-support';
import { MainView } from '.';

type MainViewProps = Parameters<typeof MainView>[0];

/** The main view in every provider, with each action a spy; without trails or a position unless given. */
export function renderMainView(overrides: Partial<MainViewProps> = {}) {
  const props: MainViewProps = {
    app: makeApp(),
    trails: [],
    pending: false,
    routeCheck: { status: 'off' },
    walkingDistances: NO_WALKING_DISTANCES,
    timeBudget: 'any',
    onTimeBudgetChange: vi.fn(),
    location: { status: 'idle' },
    startLocation: vi.fn(),
    onOpenSettings: vi.fn(),
    ...overrides,
  };
  const view = renderWithProviders(<MainView {...props} />);
  return {
    ...view,
    props,
    rerenderWith: (next: Partial<MainViewProps>) =>
      view.rerender(<MainView {...props} {...next} />),
  };
}
