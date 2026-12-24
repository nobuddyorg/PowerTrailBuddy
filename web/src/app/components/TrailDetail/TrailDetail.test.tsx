// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  makeCache,
  makeCaches,
  makeTrail,
  renderWithProviders,
} from '../fixtures.test-support';
import { formatClockTime } from '../../lib/format/dates';
import type { PickupInput } from '../../lib/trails/pickups';
import { DEFAULT_TRAIL_SETTINGS } from '../../lib/trails/types';
import { NO_WALKING_DISTANCES } from '../../lib/trails/walkingDistances';
import { sunDay } from '../../lib/ui-logic/daylight';
import type { TrailPlan } from '../MainView/useTrailPlans';
import { downloadFile } from '../ui/download';
import { TrailDetail } from '.';

vi.mock('../ui/download', () => ({ downloadFile: vi.fn() }));

const caches = makeCaches(4, 'GCSUT').map((cache, index) => ({
  ...cache,
  parking:
    index === 3
      ? { latitude: 47.5, longitude: 9.51 }
      : index === 0
        ? { latitude: 47.499, longitude: 9.5 }
        : undefined,
}));
const TRAIL = makeTrail({
  id: 'T',
  caches,
  walkMeters: 4290,
  durationMinutes: 100,
  cachesPerHour: 7.2,
  shape: 'line',
});

const NO_PICKUPS: PickupInput = {
  caches: [],
  onTrails: new Set(),
  settings: DEFAULT_TRAIL_SETTINGS,
  locallyFound: new Set(),
  walkingDistances: NO_WALKING_DISTANCES,
};

// About 33 m north of the first cache: a difficulty the settings leave off the trail.
const HARD_ONE = makeCache({
  code: 'GCSUH',
  name: 'Hard one nearby',
  difficulty: 4,
  latitude: 47.5003,
  longitude: 9.5,
});
const WITH_HARD_ONE = [caches[0], HARD_ONE, ...caches.slice(1)];
const WITH_PICKUP: PickupInput = {
  ...NO_PICKUPS,
  caches: [...caches, HARD_ONE],
  onTrails: new Set(caches.map((cache) => cache.code)),
};

// Midsummer morning at the trail: every walk ends long before sunset.
const SUMMER_MORNING = Date.parse('2026-06-21T06:00:00Z');

type DetailProps = Omit<
  Parameters<typeof TrailDetail>[0],
  'plan' | 'onPlanChange'
>;

/** Holds the plan as the panel does. */
function PlannedDetail(props: DetailProps) {
  const [plan, setPlan] = useState<TrailPlan>({
    reversed: false,
    added: new Set(),
  });
  return <TrailDetail {...props} plan={plan} onPlanChange={setPlan} />;
}

function renderDetail(overrides: Partial<DetailProps> = {}) {
  const props = {
    trail: TRAIL,
    rank: 2,
    pickupInput: NO_PICKUPS,
    onBack: vi.fn(),
    onStartWalk: vi.fn(),
    onOpenCache: vi.fn(),
    ...overrides,
  };
  return { ...renderWithProviders(<PlannedDetail {...props} />), props };
}

const rows = () => screen.getAllByTestId('trail-cache');

beforeEach(() => {
  localStorage.setItem('lang', 'en');
  vi.mocked(downloadFile).mockClear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(SUMMER_MORNING);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('TrailDetail', () => {
  it('sums the trail up', () => {
    renderDetail();
    expect(
      screen.getByRole('heading', { name: 'Trail #2' }),
    ).toBeInTheDocument();
    const stats = screen.getByRole('article');
    for (const [label, value] of [
      ['Caches', '4'],
      ['Pace', '7.2 caches/h'],
      ['Walk', '4.3 km'],
      ['Time', '1 h 40 min'],
      ['Shape', 'Line'],
    ]) {
      expect(
        within(stats).getByText(label).nextElementSibling,
      ).toHaveTextContent(value);
    }
    expect(screen.queryByText('From you')).not.toBeInTheDocument();
    expect(screen.queryByText(/look doubtful/)).not.toBeInTheDocument();
  });

  it('names the series the caches share, if any', () => {
    renderDetail();
    expect(screen.getByTestId('trail-series')).toHaveTextContent(/^Row stop$/);
    cleanup();
    const names = ['Bench', 'Lamp', 'Sign'];
    renderDetail({
      trail: makeTrail({
        caches: names.map((name) => makeCache({ name, code: name })),
      }),
    });
    expect(screen.queryByTestId('trail-series')).not.toBeInTheDocument();
  });

  it('lists the caches in walking order and goes back', () => {
    const { props } = renderDetail();
    expect(
      rows().map((row) => within(row).getAllByText(/Row stop/)[0].textContent),
    ).toEqual(['Row stop 1', 'Row stop 2', 'Row stop 3', 'Row stop 4']);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(props.onBack).toHaveBeenCalledTimes(1);
  });

  it('starts the walk forwards, or reversed when the order was turned', () => {
    const { props } = renderDetail();
    fireEvent.click(screen.getByRole('button', { name: 'Start walk' }));
    expect(props.onStartWalk).toHaveBeenLastCalledWith({
      reversed: false,
      caches,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reverse' }));
    expect(screen.getByRole('button', { name: 'Reverse' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(rows()[0]).getByText('Row stop 4')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start walk' }));
    expect(props.onStartWalk).toHaveBeenLastCalledWith({
      reversed: true,
      caches,
    });
  });

  it('offers to start at the end nearest the user, saying how far it is', () => {
    const { props } = renderDetail({
      position: { latitude: 47.5, longitude: 9.507 },
    });
    expect(
      within(screen.getByRole('article')).getByText('From you')
        .nextElementSibling,
    ).toHaveTextContent('75 m');
    fireEvent.click(
      screen.getByRole('button', {
        name: /^Start at the nearest end \(75\s+m away\)$/,
      }),
    );
    expect(props.onStartWalk).toHaveBeenCalledWith({
      reversed: false,
      fromCode: 'GCSUT4',
      caches,
    });
  });

  it('offers to start at the nearest cache of a round trip', () => {
    const { props } = renderDetail({
      trail: { ...TRAIL, returnMeters: DEFAULT_TRAIL_SETTINGS.maxGapMeters },
      position: { latitude: 47.5, longitude: 9.5025 },
    });
    expect(
      within(screen.getByRole('article')).getByText('From you')
        .nextElementSibling,
    ).toHaveTextContent('38 m');
    fireEvent.click(
      screen.getByRole('button', {
        name: /^Start at the nearest cache \(38\s+m away\)$/,
      }),
    );
    expect(props.onStartWalk).toHaveBeenCalledWith({
      reversed: false,
      fromCode: 'GCSUT2',
      caches,
    });

    // The way round is the user's choice, as the walk is as long either way.
    fireEvent.click(screen.getByRole('button', { name: 'Reverse' }));
    fireEvent.click(screen.getByTestId('start-nearest'));
    expect(props.onStartWalk).toHaveBeenLastCalledWith({
      reversed: true,
      fromCode: 'GCSUT2',
      caches,
    });
  });

  it('points to the parking nearest the start, which turns with the order', () => {
    renderDetail();
    const parking = screen.getByTestId('trail-parking');
    expect(parking).toHaveAttribute(
      'href',
      'geo:47.499000,9.500000?q=47.499000,9.500000(Parking%2C%20trail%20%232)',
    );
    expect(parking).toHaveTextContent('N 47° 29.940′ E 009° 30.000′');
    fireEvent.click(screen.getByRole('button', { name: 'Reverse' }));
    expect(screen.getByTestId('trail-parking')).toHaveTextContent(
      'N 47° 30.000′ E 009° 30.600′',
    );
  });

  it('says how far the parking is from the first cache, which Reverse changes', () => {
    renderDetail({
      trail: {
        ...TRAIL,
        caches: caches.map((cache, index) =>
          index === 0 ? cache : { ...cache, parking: undefined },
        ),
      },
    });
    const parking = screen.getByTestId('trail-parking');
    expect(parking).toHaveTextContent(/110\s+m from the first cache · N 47°/);
    fireEvent.click(screen.getByRole('button', { name: 'Reverse' }));
    expect(parking).toHaveTextContent(/460\s+m from the first cache · N 47°/);
  });

  it('points to the parking with Apple Maps on an iPhone', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    );
    renderDetail();
    expect(screen.getByTestId('trail-parking')).toHaveAttribute(
      'href',
      'https://maps.apple.com/?ll=47.499000,9.500000&q=Parking%2C%20trail%20%232',
    );
  });

  it('says when a walk started now gets back, before sunset', () => {
    renderDetail();
    const light = screen.getByTestId('trail-daylight');
    expect(light).toHaveAttribute('data-dark', 'false');
    expect(light).toHaveTextContent(
      /^Start now and you are back around .+, before sunset at .+\.$/,
    );
  });

  it('warns when the walk runs past sunset, counting the caches added to it', () => {
    const sun = sunDay(SUMMER_MORNING, TRAIL.center);
    if (sun.kind !== 'rises') throw new Error('the sun always rises here');
    // The trail's 100 minutes end a minute before sunset; the detour does not.
    vi.setSystemTime(sun.sunsetMs - 101 * 60_000);
    renderDetail({ pickupInput: WITH_PICKUP });
    const light = () => screen.getByTestId('trail-daylight');
    expect(light()).toHaveAttribute('data-dark', 'false');
    fireEvent.click(
      screen.getByRole('button', { name: 'Add Hard one nearby to the walk' }),
    );
    expect(light()).toHaveAttribute('data-dark', 'true');
    expect(light()).toHaveTextContent(/after sunset at .+\. Take a torch\.$/);
  });

  it('says by when to start to be back before sunset, counting the caches added', () => {
    const sun = sunDay(SUMMER_MORNING, TRAIL.center);
    if (sun.kind !== 'rises') throw new Error('the sun always rises here');
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    const startBy = (minutes: number) =>
      `Start by ${formatClockTime(sun.sunsetMs - minutes * 60_000, { locale: 'en', timeZone })} to be back before sunset.`;
    renderDetail({ pickupInput: WITH_PICKUP });
    const start = screen.getByTestId('trail-daylight-start');
    expect(start.textContent).toBe(startBy(100));
    fireEvent.click(
      screen.getByRole('button', { name: 'Add Hard one nearby to the walk' }),
    );
    expect(start.textContent).not.toBe(startBy(100));
  });

  it('says in the evening between when to start for daylight, and nothing when no day is long enough', () => {
    vi.setSystemTime(Date.parse('2026-12-04T19:00:00Z'));
    renderDetail();
    expect(screen.getByTestId('trail-daylight-start')).toHaveTextContent(
      /^For daylight all the way, start between .+ and .+\.$/,
    );
    cleanup();
    renderDetail({ trail: { ...TRAIL, durationMinutes: 600 } });
    expect(
      screen.queryByTestId('trail-daylight-start'),
    ).not.toBeInTheDocument();
  });

  it('says how dark it is after sunset and before sunrise', () => {
    const sun = sunDay(SUMMER_MORNING, TRAIL.center);
    if (sun.kind !== 'rises') throw new Error('the sun always rises here');
    vi.setSystemTime(sun.sunsetMs + 60_000);
    renderDetail();
    expect(screen.getByTestId('trail-daylight')).toHaveTextContent(
      /^The sun set at .+: this walk is in the dark\.$/,
    );
    cleanup();
    vi.setSystemTime(sun.sunriseMs - 60_000);
    renderDetail();
    expect(screen.getByTestId('trail-daylight')).toHaveTextContent(
      /^It is dark until sunrise at .+\.$/,
    );
  });

  it('knows the midnight sun and the polar night', () => {
    const arctic = makeTrail({ center: { latitude: 69.65, longitude: 18.96 } });
    renderDetail({ trail: arctic });
    expect(screen.getByTestId('trail-daylight')).toHaveTextContent(
      /The sun does not set here today\.$/,
    );
    cleanup();
    vi.setSystemTime(Date.parse('2026-12-21T12:00:00Z'));
    renderDetail({ trail: arctic });
    expect(screen.getByTestId('trail-daylight')).toHaveTextContent(
      'The sun does not rise here today: this walk is in the dark.',
    );
  });

  it('offers the caches close by, and takes the ones added on the walk', () => {
    const { props } = renderDetail({ pickupInput: WITH_PICKUP });
    const section = screen.getByTestId('trail-pickups');
    expect(
      within(section).getByRole('heading', { name: 'Close by, off the trail' }),
    ).toBeInTheDocument();
    expect(within(section).getByTestId('trail-pickup-facts')).toHaveTextContent(
      /^GCSUH · Traditional · D 4 \/ T 2 · \+48\s+m, \+4\s+min$/,
    );
    expect(
      screen.queryByTestId('trail-pickups-summary'),
    ).not.toBeInTheDocument();

    const add = within(section).getByRole('button', {
      name: 'Add Hard one nearby to the walk',
    });
    fireEvent.click(add);
    expect(add).toHaveAttribute('aria-pressed', 'true');
    expect(add).toHaveTextContent('Added');
    expect(screen.getByTestId('trail-pickups-summary')).toHaveTextContent(
      /^1 added: \+48\s+m, \+4\s+min$/,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Start walk' }));
    expect(props.onStartWalk).toHaveBeenLastCalledWith({
      reversed: false,
      caches: WITH_HARD_ONE,
    });

    fireEvent.click(add);
    expect(add).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Start walk' }));
    expect(props.onStartWalk).toHaveBeenLastCalledWith({
      reversed: false,
      caches,
    });
  });

  it('takes the added caches when starting at the nearest end, and opens one', () => {
    const { props } = renderDetail({
      pickupInput: WITH_PICKUP,
      position: { latitude: 47.5, longitude: 9.507 },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Add Hard one nearby to the walk' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: /^Start at the nearest end/ }),
    );
    expect(props.onStartWalk).toHaveBeenCalledWith({
      reversed: false,
      fromCode: 'GCSUT4',
      caches: WITH_HARD_ONE,
    });
    fireEvent.click(screen.getByTestId('trail-pickup-open'));
    expect(props.onOpenCache).toHaveBeenCalledWith('GCSUH');
  });

  it('shows no section without caches close by', () => {
    renderDetail();
    expect(screen.queryByTestId('trail-pickups')).not.toBeInTheDocument();
  });

  it('calls a compact trail an area', () => {
    renderDetail({ trail: makeTrail({ shape: 'area' }) });
    expect(
      within(screen.getByRole('article')).getByText('Shape').nextElementSibling,
    ).toHaveTextContent('Area');
  });

  it('has no parking entry when the caches list none', () => {
    renderDetail({ trail: makeTrail({ caches: makeCaches(3) }) });
    expect(screen.queryByTestId('trail-parking')).not.toBeInTheDocument();
  });

  it('warns about doubtful caches', () => {
    const trail = makeTrail({
      caches: [
        ...makeCaches(3),
        makeCache({
          code: 'GCSUY',
          recentLogs: [
            { type: 'dnf', date: '2026-01-02' },
            { type: 'dnf', date: '2026-01-01' },
          ],
        }),
        makeCache({
          code: 'GCSUZ',
          recentLogs: [{ type: 'maintenance', date: '2026-01-02' }],
        }),
      ],
    });
    renderDetail({ trail });
    expect(screen.getByText(/2 caches look doubtful/)).toBeInTheDocument();
  });

  it('exports the trail as GPX in the shown order and confirms', () => {
    renderDetail();
    fireEvent.click(screen.getByRole('button', { name: 'Reverse' }));
    fireEvent.click(screen.getByRole('button', { name: 'Export GPX' }));
    const [{ name, data, type }] = vi.mocked(downloadFile).mock.calls[0];
    expect(name).toBe('powertrail-T.gpx');
    expect(type).toBe('application/gpx+xml');
    const gpx = data as string;
    expect(gpx).toContain('PowerTrailBuddy – Trail #2');
    expect(gpx.indexOf('GCSUT4')).toBeLessThan(gpx.indexOf('GCSUT1'));
    expect(screen.getByTestId('toast')).toHaveTextContent('GPX file saved');
  });

  it('exports the caches added from close by, in the order the walk fetches them', () => {
    renderDetail({ pickupInput: WITH_PICKUP });
    const exportedCodes = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Export GPX' }));
      const gpx = vi.mocked(downloadFile).mock.lastCall![0].data as string;
      const codesOf = (tag: string) =>
        [...gpx.matchAll(new RegExp(`<${tag}[^>]*><name>(GC\\w+)<`, 'g'))].map(
          (match) => match[1],
        );
      const route = codesOf('rtept');
      expect(codesOf('wpt')).toEqual(route);
      return route;
    };
    const own = ['GCSUT1', 'GCSUT2', 'GCSUT3', 'GCSUT4'];
    expect(exportedCodes()).toEqual(own);
    fireEvent.click(
      screen.getByRole('button', { name: 'Add Hard one nearby to the walk' }),
    );
    const walked = ['GCSUT1', 'GCSUH', ...own.slice(1)];
    expect(exportedCodes()).toEqual(walked);
    fireEvent.click(screen.getByRole('button', { name: 'Reverse' }));
    expect(exportedCodes()).toEqual(walked.reverse());
  });

  it('opens a cache row to every action, and shows the cache on the map', () => {
    const { props } = renderDetail({
      trail: makeTrail({
        caches: [
          makeCache({
            code: 'GCSUQ',
            name: 'Odd one',
            recentLogs: [{ type: 'maintenance', date: '2026-01-01' }],
          }),
        ],
      }),
    });
    const [row] = rows();
    const toggle = within(row).getByRole('button', { name: /Odd one/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(within(row).getByRole('link', { name: 'Cache page' })).toBeVisible();
    expect(within(row).getByTestId('health-badge')).toHaveTextContent(
      'Needs maintenance',
    );
    fireEvent.click(within(row).getByRole('button', { name: 'Mark as found' }));
    expect(screen.getByTestId('toast')).toHaveTextContent(
      'GCSUQ marked as found',
    );
    fireEvent.click(within(row).getByRole('button', { name: 'Show on map' }));
    expect(props.onOpenCache).toHaveBeenCalledWith('GCSUQ');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });
});
