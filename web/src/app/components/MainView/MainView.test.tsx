// @vitest-environment jsdom
import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { stubCloseWatchers } from '../../closeWatcher.test-support';
import { DEFAULT_PREFERENCES } from '../../data/store';
import { DEFAULT_TRAIL_SETTINGS, type Trail } from '../../lib/trails/types';
import { NO_WALKING_DISTANCES } from '../../lib/trails/walkingDistances';
import type { GeolocationState } from '../../useGeolocation';
import type { RouteCheck } from '../../useWalkingDistances';
import {
  makeApp,
  makeCache,
  makeCaches,
  makeTrail,
  renderWithProviders,
} from '../fixtures.test-support';
import { mapStub } from '../Map/mapStub.test-support';
import { MainView } from '.';

vi.mock('../Map', () => import('../Map/mapStub.test-support'));

const FIRST = makeTrail({ id: 'first', caches: makeCaches(3, 'GCONE') });
const SECOND = makeTrail({
  id: 'second',
  caches: makeCaches(3, 'GCTWO').map((cache) => ({
    ...cache,
    latitude: 47.6,
  })),
  cachesPerHour: 5,
  walkMeters: 6000,
});
const LONER = makeCache({
  code: 'GCLONE',
  name: 'Lonely Stump',
  latitude: 47.7,
});
const CACHES = [...FIRST.caches, ...SECOND.caches, LONER];
const LOCATED: GeolocationState = {
  status: 'located',
  position: { latitude: 47.5, longitude: 9.5 },
  accuracyMeters: 8,
  gpsHeading: 45,
  speed: 1.5,
  fixedAt: 0,
};

function setWide(wide: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: wide && query === '(min-width: 1024px)',
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

function renderMain({
  trails = [FIRST, SECOND],
  location = { status: 'idle' },
  app = makeApp({ caches: CACHES }),
}: {
  trails?: Trail[];
  location?: GeolocationState;
  app?: ReturnType<typeof makeApp>;
} = {}) {
  const props = {
    app,
    trails,
    pending: false,
    routeCheck: { status: 'off' } as RouteCheck,
    walkingDistances: NO_WALKING_DISTANCES,
    timeBudget: 'any' as const,
    onTimeBudgetChange: vi.fn(),
    location,
    startLocation: vi.fn(),
    onOpenSettings: vi.fn(),
  };
  const view = renderWithProviders(<MainView {...props} />);
  return {
    ...view,
    props,
    rerenderWith: (next: Partial<typeof props>) =>
      view.rerender(<MainView {...props} {...next} />),
  };
}

const tap = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole('button', { name }));
const tones = () =>
  mapStub.props?.content.markers.map((marker) => [marker.code, marker.tone]);
const outsideTones = () =>
  mapStub.props?.background.map((marker) => [marker.code, marker.tone]);

beforeEach(() => {
  localStorage.setItem('lang', 'en');
  setWide(false);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('MainView', () => {
  it('lists the trails in a bottom sheet over the map on a phone', () => {
    renderMain();
    const sheet = screen.getByTestId('bottom-sheet');
    expect(within(sheet).getAllByTestId('trail-card')).toHaveLength(2);
    expect(within(sheet).getByTestId('cache-count')).toHaveTextContent(
      '7 caches imported',
    );
    expect(screen.queryByTestId('side-panel')).not.toBeInTheDocument();
    expect(mapStub.props?.coveredBottom).toBeGreaterThan(0);
  });

  it('puts the list in a side panel on a wide screen', () => {
    setWide(true);
    renderMain();
    expect(
      within(screen.getByTestId('side-panel')).getAllByTestId('trail-card'),
    ).toHaveLength(2);
    expect(screen.queryByTestId('bottom-sheet')).not.toBeInTheDocument();
    expect(mapStub.props?.coveredBottom).toBe(0);
  });

  it('frames every trail at first, and the caches when no trail was found', () => {
    renderMain();
    expect(mapStub.props?.frame?.points).toHaveLength(6);
    renderMain({ trails: [] });
    expect(mapStub.props?.frame?.points).toHaveLength(7);
  });

  it('frames the trails once when the first search finishes after the first paint', () => {
    const { rerenderWith } = renderMain({ trails: [] });
    const before = mapStub.props?.frame?.id ?? 0;
    rerenderWith({ trails: [FIRST] });
    expect(mapStub.props?.frame?.id).toBe(before + 1);
    expect(mapStub.props?.frame?.points).toEqual(FIRST.caches);
    rerenderWith({ trails: [FIRST, SECOND] });
    expect(mapStub.props?.frame?.id).toBe(before + 1);
  });

  it('opens a trail from its card, emphasises it on the map, and goes back', () => {
    renderMain();
    fireEvent.click(screen.getAllByTestId('trail-card')[1]);
    expect(
      screen.getByRole('heading', { name: 'Trail #2' }),
    ).toBeInTheDocument();
    expect(mapStub.props?.frame?.points).toEqual(SECOND.caches);
    expect(
      mapStub.props?.content.lines.find((line) => line.trailId === 'second')
        ?.tone,
    ).toBe('selected');
    expect(
      mapStub.props?.content.lines.find((line) => line.trailId === 'first')
        ?.tone,
    ).toBe('faded');
    tap('Back');
    expect(screen.getAllByTestId('trail-card')).toHaveLength(2);
  });

  it('opens a trail tapped on the map and starts its walk', () => {
    const { props } = renderMain();
    tap('map trail first');
    tap('Start walk');
    expect(props.app.startWalk).toHaveBeenCalledWith(FIRST, {
      reversed: false,
      caches: FIRST.caches,
    });
  });

  it('opens a cache tapped on the map, with the way to its trail', () => {
    renderMain();
    tap('map cache GCONE2');
    expect(
      screen.getByRole('heading', { name: 'Row stop 2' }),
    ).toBeInTheDocument();
    expect(tones()).toContainEqual(['GCONE2', 'target']);
    tap('All trails');
    expect(screen.getAllByTestId('trail-card')).toHaveLength(2);
  });

  it('starts the walk of a trail at the cache tapped on the map', () => {
    const { props } = renderMain();
    tap('map cache GCONE2');
    tap('Start the walk here');
    expect(props.app.startWalk).toHaveBeenCalledWith(FIRST, {
      fromCode: 'GCONE2',
    });
  });

  it('says why a cache is on no trail, and opens the settings that decide it', () => {
    const { props } = renderMain({
      app: makeApp({
        caches: CACHES,
        settings: { ...DEFAULT_TRAIL_SETTINGS, maxTerrain: 1 },
      }),
    });
    tap('map cache GCLONE');
    expect(screen.getByTestId('left-out-reason')).toHaveTextContent(
      'Terrain 2 is above your limit of 1.',
    );
    tap('Open settings');
    expect(props.onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('counts an ignored cache as marked, with no way to the settings', () => {
    renderMain({
      app: makeApp({ caches: CACHES, ignored: new Set(['GCLONE']) }),
    });
    tap('map cache GCLONE');
    expect(screen.getByTestId('left-out-reason')).toHaveTextContent(
      'You marked it as found or ignore it.',
    );
    expect(
      screen.queryByRole('button', { name: 'Open settings' }),
    ).not.toBeInTheDocument();
  });

  it('goes back from a cache to the trail it was opened from', () => {
    renderMain();
    tap('map trail second');
    tap('map cache GCLONE');
    expect(
      screen.getByRole('heading', { name: 'Lonely Stump' }),
    ).toBeInTheDocument();
    tap('map cache GCTWO1');
    tap('Back');
    expect(
      screen.getByRole('heading', { name: 'Trail #2' }),
    ).toBeInTheDocument();
  });

  it("goes back one view at a time on Android's Back, and leaves the list's to the browser", () => {
    const { pressBack } = stubCloseWatchers();
    renderMain();
    tap('map trail second');
    tap('map cache GCLONE');
    tap('map cache GCTWO1');
    expect(pressBack()).toBe(true);
    expect(
      screen.getByRole('heading', { name: 'Trail #2' }),
    ).toBeInTheDocument();
    expect(pressBack()).toBe(true);
    expect(screen.getAllByTestId('trail-card')).toHaveLength(2);
    expect(pressBack()).toBe(false);
  });

  it('finds a cache by name in the search and shows it', () => {
    renderMain();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a cache' }), {
      target: { value: 'lonely' },
    });
    fireEvent.click(screen.getByTestId('search-result'));
    expect(
      screen.getByRole('heading', { name: 'Lonely Stump' }),
    ).toBeInTheDocument();
    expect(mapStub.props?.frame?.points).toEqual([LONER]);
    expect(mapStub.props?.frame?.zoom).toBeUndefined();
  });

  it('keeps the zoom for a cache tapped on the map', () => {
    renderMain();
    tap('map cache GCLONE');
    expect(mapStub.props?.frame?.points).toEqual([LONER]);
    expect(mapStub.props?.frame?.zoom).toBe('keep');
  });

  it("shows what is left of the trail on Android's Back, though a find changed its id", () => {
    const { pressBack } = stubCloseWatchers();
    const { rerenderWith } = renderMain();
    tap('map trail second');
    tap('map cache GCTWO1');
    const left = makeTrail({ id: 'left', caches: SECOND.caches.slice(1) });
    rerenderWith({ trails: [FIRST, left] });
    act(() => void pressBack());
    expect(mapStub.props?.frame?.points).toEqual(left.caches);
  });

  it('shows the whole trail again on the way back from a cache, at the height the sheet has', () => {
    renderMain({ location: LOCATED });
    tap('map trail second');
    tap('map cache GCTWO1');
    tap('Show and follow my position');
    fireEvent.keyDown(screen.getByTestId('sheet-handle'), { key: 'Home' });
    const before = mapStub.props?.frame?.id ?? 0;
    tap('Back');
    expect(mapStub.props?.frame?.id).toBe(before + 1);
    expect(mapStub.props?.frame?.points).toEqual(SECOND.caches);
    expect(mapStub.props?.frame?.zoom).toBeUndefined();
    expect(mapStub.props?.follow).toEqual([]);
    expect(screen.getByTestId('bottom-sheet')).toHaveAttribute(
      'data-snap',
      'peek',
    );
  });

  it('leaves the map alone on the way back to the list, or to a trail that has gone', () => {
    const { rerenderWith } = renderMain();
    tap('map trail first');
    const framed = mapStub.props?.frame;
    tap('Back');
    expect(mapStub.props?.frame).toBe(framed);
    tap('map trail first');
    tap('map cache GCLONE');
    const onCache = mapStub.props?.frame;
    rerenderWith({ trails: [SECOND] });
    tap('Back');
    expect(mapStub.props?.frame).toBe(onCache);
  });

  it('ignores a selection that matches nothing', () => {
    renderMain();
    mapStub.props?.onSelectTrail?.('gone');
    mapStub.props?.onSelectCache?.('GCNONE');
    expect(screen.getAllByTestId('trail-card')).toHaveLength(2);
  });

  it('says so when the trail or cache shown has gone, and goes back', () => {
    const app = makeApp({ caches: CACHES });
    const { rerenderWith } = renderMain({ app });
    tap('map trail first');
    rerenderWith({ trails: [SECOND] });
    expect(screen.getByText(/no longer here/)).toBeInTheDocument();
    tap('Back');
    tap('map cache GCLONE');
    rerenderWith({ app: { ...app, caches: FIRST.caches } });
    expect(screen.getByText(/no longer here/)).toBeInTheDocument();
  });

  it('sorts and filters the cards, keeping the sort as a preference', () => {
    const { props } = renderMain();
    fireEvent.change(screen.getByRole('combobox', { name: 'Sort trails' }), {
      target: { value: 'caches' },
    });
    expect(props.app.setPreferences).toHaveBeenCalledWith({ sort: 'caches' });
    tap('≤ 5 km');
    expect(screen.getAllByTestId('trail-card')).toHaveLength(1);
  });

  it('opens the settings from a list without trails', () => {
    const { props } = renderMain({ trails: [] });
    tap('Open settings');
    expect(props.onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('shows the position with its course, follows it on locate, and stops when the map is panned', () => {
    const { props } = renderMain({ location: LOCATED });
    expect(mapStub.props?.position).toEqual({
      coordinates: LOCATED.status === 'located' && LOCATED.position,
      accuracyMeters: 8,
      heading: 45,
    });
    expect(screen.getAllByTestId('trail-distance')).toHaveLength(2);
    const locate = screen.getByRole('button', {
      name: 'Show and follow my position',
    });
    fireEvent.click(locate);
    expect(props.startLocation).toHaveBeenCalledTimes(1);
    expect(locate).toHaveAttribute('aria-pressed', 'true');
    expect(mapStub.props?.follow).toHaveLength(1);
    tap('map pan');
    expect(locate).toHaveAttribute('aria-pressed', 'false');
    expect(mapStub.props?.follow).toEqual([]);
  });

  it('asks for the position from the list too, without making the map follow', () => {
    const { props, rerenderWith } = renderMain();
    tap('Near me');
    expect(props.startLocation).toHaveBeenCalledTimes(1);
    rerenderWith({ location: { status: 'waiting' } });
    expect(screen.getByTestId('trail-location')).toHaveTextContent(
      'Finding your position…',
    );
    // 11 km north of the first trail: only the second is near.
    rerenderWith({
      location: { ...LOCATED, position: { latitude: 47.6, longitude: 9.5 } },
    });
    expect(screen.getByTestId('trail-count')).toHaveTextContent(
      '1 of 2 trails',
    );
    expect(mapStub.props?.follow).toEqual([]);
  });

  it('draws no course for a position standing still', () => {
    renderMain({ location: { ...LOCATED, speed: 0 } });
    expect(mapStub.props?.position?.heading).toBeUndefined();
  });

  it('shows or hides the caches outside any trail', () => {
    const { props } = renderMain();
    expect(outsideTones()).toEqual([['GCLONE', 'other']]);
    tap('Show caches outside trails');
    expect(props.app.setPreferences).toHaveBeenCalledWith({
      showOtherCaches: false,
    });
    renderMain({
      app: makeApp({
        caches: CACHES,
        preferences: { ...DEFAULT_PREFERENCES, showOtherCaches: false },
      }),
    });
    expect(outsideTones()).toEqual([]);
  });

  it('leaves the caches outside any trail alone when a trail or a cache is opened', () => {
    renderMain();
    const before = mapStub.props;
    tap('map trail first');
    tap('map cache GCLONE');
    expect(mapStub.props?.content).not.toBe(before?.content);
    expect(mapStub.props?.background).toBe(before?.background);
    expect(mapStub.props?.guideLine).toEqual([]);
  });

  it.each(['Home', 'End'])(
    'brings the sheet from either end (%s) to half height, to show what was picked',
    (key) => {
      renderMain();
      const sheet = screen.getByTestId('bottom-sheet');
      fireEvent.keyDown(screen.getByTestId('sheet-handle'), { key });
      expect(sheet).not.toHaveAttribute('data-snap', 'half');
      tap('map trail first');
      expect(sheet).toHaveAttribute('data-snap', 'half');
    },
  );

  it('gives the search the full sheet, until a result is picked', () => {
    renderMain();
    const sheet = screen.getByTestId('bottom-sheet');
    const search = screen.getByRole('searchbox', { name: 'Find a cache' });
    fireEvent.focus(search);
    expect(sheet).toHaveAttribute('data-snap', 'full');
    fireEvent.change(search, { target: { value: 'lonely' } });
    fireEvent.click(screen.getByTestId('search-result'));
    expect(sheet).toHaveAttribute('data-snap', 'half');
  });

  it('keeps the height of the sheet while the side panel stands in for it', () => {
    const { rerenderWith } = renderMain();
    fireEvent.keyDown(screen.getByTestId('sheet-handle'), { key: 'Home' });
    setWide(true);
    rerenderWith({});
    fireEvent.focus(screen.getByRole('searchbox', { name: 'Find a cache' }));
    tap('map trail first');
    setWide(false);
    rerenderWith({});
    expect(screen.getByTestId('bottom-sheet')).toHaveAttribute(
      'data-snap',
      'peek',
    );
  });

  it('frames for the half height when the sheet is full, and for less at its peek', () => {
    renderMain();
    const atHalf = mapStub.props?.coveredBottom;
    fireEvent.keyDown(screen.getByTestId('sheet-handle'), { key: 'End' });
    expect(mapStub.props?.coveredBottom).toBe(atHalf);
    fireEvent.keyDown(screen.getByTestId('sheet-handle'), { key: 'Home' });
    expect(mapStub.props?.coveredBottom).toBeLessThan(atHalf!);
  });

  it('shows the next cache tapped on the map with its hint hidden again', () => {
    renderMain({
      app: makeApp({
        caches: CACHES.map((cache) => ({ ...cache, hint: `At ${cache.code}` })),
      }),
    });
    tap('map cache GCONE1');
    tap('Show hint');
    expect(screen.getByText('At GCONE1')).toBeVisible();
    tap('map cache GCONE2');
    expect(screen.getByText('At GCONE2')).not.toBeVisible();
  });
});

describe('MainView focus', () => {
  const heading = (name: string) => screen.getByRole('heading', { name });
  const press = (element: HTMLElement) => {
    element.focus();
    fireEvent.click(element);
  };

  it("moves to a trail's title, and back to its card", () => {
    renderMain();
    press(screen.getAllByTestId('trail-card')[1]);
    expect(heading('Trail #2')).toHaveFocus();
    press(screen.getByTestId('trail-back'));
    expect(screen.getAllByTestId('trail-card')[1]).toHaveFocus();
  });

  it("moves to a cache's name, and back to its row in the trail", () => {
    renderMain();
    press(screen.getAllByTestId('trail-card')[0]);
    press(screen.getAllByTestId('trail-cache-toggle')[1]);
    press(screen.getByRole('button', { name: 'Show on map' }));
    expect(heading('Row stop 2')).toHaveFocus();
    press(screen.getByTestId('cache-back'));
    expect(screen.getAllByTestId('trail-cache-toggle')[1]).toHaveFocus();
  });

  it('falls back to the panel when the way in is gone', () => {
    renderMain();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a cache' }), {
      target: { value: 'lonely' },
    });
    press(screen.getByTestId('search-result'));
    expect(heading('Lonely Stump')).toHaveFocus();
    press(screen.getByTestId('cache-back'));
    expect(document.activeElement).toContainElement(
      screen.getByRole('searchbox', { name: 'Find a cache' }),
    );
  });

  it('leaves focus on the map that picked a trail or a cache', () => {
    renderMain();
    press(screen.getByRole('button', { name: 'map trail first' }));
    expect(
      screen.getByRole('button', { name: 'map trail first' }),
    ).toHaveFocus();
    press(screen.getByRole('button', { name: 'map cache GCONE2' }));
    expect(
      screen.getByRole('button', { name: 'map cache GCONE2' }),
    ).toHaveFocus();
  });

  it('takes no focus before the user has done anything', () => {
    Object.defineProperty(navigator, 'userActivation', {
      value: { hasBeenActive: false },
      configurable: true,
    });
    renderMain();
    fireEvent.click(screen.getAllByTestId('trail-card')[0]);
    expect(document.body).toHaveFocus();
    Reflect.deleteProperty(navigator, 'userActivation');
  });
});
