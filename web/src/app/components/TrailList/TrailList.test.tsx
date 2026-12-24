// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { arrangeTrails } from '../../lib/ui-logic/trailCards';
import {
  makeCache,
  makeCaches,
  makeTrail,
  renderWithI18n,
} from '../fixtures.test-support';
import { TrailList } from '.';

const doubtful = makeTrail({
  id: 'D',
  caches: [
    ...makeCaches(10, 'GCSUD'),
    makeCache({
      code: 'GCSUX1',
      recentLogs: [
        { type: 'dnf', date: '2026-01-02' },
        { type: 'dnf', date: '2026-01-01' },
      ],
    }),
    makeCache({
      code: 'GCSUX2',
      recentLogs: [{ type: 'maintenance', date: '2026-01-02' }],
    }),
    makeCache({
      code: 'GCSUX3',
      recentLogs: [{ type: 'maintenance', date: '2026-01-02' }],
    }),
  ],
  walkMeters: 4300,
  durationMinutes: 100,
  cachesPerHour: 8.4,
  shape: 'area',
});
const plain = makeTrail({
  id: 'P',
  caches: makeCaches(12, 'GCSUP'),
  shape: 'line',
  cachesPerHour: 7.25,
});

function renderList(overrides: Partial<Parameters<typeof TrailList>[0]> = {}) {
  const props = {
    cards: arrangeTrails([doubtful, plain], { sort: 'rate', filters: [] }),
    trailCount: 2,
    pending: false,
    sort: 'rate' as const,
    timeBudget: 'any' as const,
    filters: [],
    locationStatus: 'located' as const,
    onNeedPosition: vi.fn(),
    onSortChange: vi.fn(),
    onTimeBudgetChange: vi.fn(),
    onFiltersChange: vi.fn(),
    onSelect: vi.fn(),
    onOpenSettings: vi.fn(),
    ...overrides,
  };
  const { rerender } = renderWithI18n(<TrailList {...props} />);
  return {
    ...props,
    rerenderWith: (next: Partial<typeof props>) =>
      rerender(<TrailList {...props} {...next} />),
  };
}

// Midsummer morning where the synthetic trails are: every walk ends long before sunset.
const SUMMER_MORNING = Date.parse('2026-06-21T06:00:00Z');

beforeEach(() => {
  localStorage.setItem('lang', 'en');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(SUMMER_MORNING);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('TrailList', () => {
  it('ranks each trail with its numbers, shape and doubtful caches', () => {
    renderList();
    expect(
      screen.getByRole('heading', { name: '2 trails' }),
    ).toBeInTheDocument();
    const [first, second] = screen.getAllByTestId('trail-card');
    expect(first).toHaveTextContent('Trail #1');
    expect(first).toHaveTextContent('8.4 caches/h');
    expect(first).toHaveTextContent('13 caches · 4.3 km · 1 h 40 min');
    expect(first).toHaveTextContent('Area');
    expect(within(first).getByTestId('trail-health')).toHaveTextContent(
      '1 with recent DNFs · 2 need maintenance',
    );
    expect(second).toHaveTextContent('Line');
    expect(
      within(second).queryByTestId('trail-health'),
    ).not.toBeInTheDocument();
  });

  it('names the series the caches of a trail share, if any', () => {
    const mixed = makeTrail({
      id: 'M',
      caches: ['Bench', 'Lamp', 'Sign'].map((name) =>
        makeCache({ name, code: name }),
      ),
    });
    renderList({
      cards: arrangeTrails([plain, mixed], { sort: 'rate', filters: [] }),
    });
    const [first, second] = screen.getAllByTestId('trail-card');
    expect(within(first).getByTestId('trail-card-series')).toHaveTextContent(
      /^Row stop$/,
    );
    expect(
      within(second).queryByTestId('trail-card-series'),
    ).not.toBeInTheDocument();
  });

  it('uses the singular for one of a kind', () => {
    const one = makeTrail({
      caches: [
        makeCache({
          code: 'GCSU1',
          recentLogs: [{ type: 'maintenance', date: '2026-01-02' }],
        }),
      ],
    });
    renderList({
      cards: arrangeTrails([one], { sort: 'rate', filters: [] }),
      trailCount: 1,
    });
    expect(
      screen.getByRole('heading', { name: '1 trail' }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('trail-card')).toHaveTextContent('1 cache ·');
    expect(screen.getByTestId('trail-health')).toHaveTextContent(
      '1 needs maintenance',
    );
  });

  it('shows how far each trail is from the user, when known', () => {
    renderList({
      cards: arrangeTrails([plain], {
        sort: 'rate',
        filters: [],
        position: { latitude: 47.5, longitude: 9.4 },
      }),
    });
    expect(screen.getByTestId('trail-distance')).toHaveTextContent(
      '7.5 km away',
    );
  });

  it('opens a trail', () => {
    const { onSelect } = renderList();
    fireEvent.click(screen.getAllByTestId('trail-card')[1]);
    expect(onSelect).toHaveBeenCalledWith('P');
  });

  it('changes the sort', () => {
    const { onSortChange } = renderList();
    fireEvent.change(screen.getByRole('combobox', { name: 'Sort trails' }), {
      target: { value: 'shortest' },
    });
    expect(onSortChange).toHaveBeenCalledWith('shortest');
    expect(
      within(screen.getByRole('combobox', { name: 'Sort trails' }))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Best rate', 'Most caches', 'Nearest to me', 'Shortest']);
  });

  it('turns quick filters on and off', () => {
    const { onFiltersChange } = renderList({ filters: ['near'] });
    const group = screen.getByRole('group', { name: 'Filter trails' });
    expect(
      within(group).getByRole('button', { name: 'Near me' }),
    ).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(group).getByRole('button', { name: '≤ 5 km' }));
    expect(onFiltersChange).toHaveBeenLastCalledWith(['near', 'short']);
    fireEvent.click(within(group).getByRole('button', { name: 'Near me' }));
    expect(onFiltersChange).toHaveBeenLastCalledWith([]);
  });

  it('offers the time the user has, from any to four hours', () => {
    const { onTimeBudgetChange } = renderList({ timeBudget: 90 });
    const time = screen.getByRole('combobox', { name: 'Time' });
    expect(time).toHaveValue('90');
    expect(
      within(time)
        .getAllByRole('option')
        // Units keep to their value with a no-break space.
        .map((option) => option.textContent?.replaceAll('\u00a0', ' ')),
    ).toEqual(['Any', '1 h', '1 h 30 min', '2 h', '3 h', '4 h']);
    fireEvent.change(time, { target: { value: '240' } });
    expect(onTimeBudgetChange).toHaveBeenLastCalledWith(240);
    fireEvent.change(time, { target: { value: 'any' } });
    expect(onTimeBudgetChange).toHaveBeenLastCalledWith('any');
  });

  it('says when no trail fits the time, and keeps the time at hand to change', () => {
    renderList({ cards: [], trailCount: 0, timeBudget: 60 });
    expect(
      screen.getByText(/No power trail fits into this time/),
    ).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Time' })).toHaveValue('60');
  });

  it('leaves the time out of an empty list when any time is allowed', () => {
    renderList({ cards: [], trailCount: 0 });
    expect(
      screen.getByText(/No power trails with the current settings/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('combobox', { name: 'Time' }),
    ).not.toBeInTheDocument();
  });

  it('marks a trail that, started now, ends after dark', () => {
    renderList();
    expect(screen.queryByTestId('trail-dark')).not.toBeInTheDocument();
    cleanup();
    // A winter afternoon: the 100 minutes of the first trail run past sunset.
    vi.setSystemTime(Date.parse('2026-12-04T15:00:00Z'));
    renderList();
    const [first] = screen.getAllByTestId('trail-card');
    expect(within(first).getByTestId('trail-dark')).toHaveTextContent(
      'After dark',
    );
  });

  it('leaves the mark out when every walk would be in the dark, and it tells none apart', () => {
    for (const moment of ['2026-12-04T18:00:00Z', '2026-12-04T05:00:00Z']) {
      vi.setSystemTime(Date.parse(moment));
      renderList();
      expect(screen.queryByTestId('trail-dark')).not.toBeInTheDocument();
      cleanup();
    }
  });

  it('keeps focus on the time when it leaves no trail, and when trails return', () => {
    const { cards, rerenderWith } = renderList();
    const time = screen.getByRole('combobox', { name: 'Time' });
    time.focus();
    fireEvent.change(time, { target: { value: '60' } });
    rerenderWith({ cards: [], trailCount: 0, timeBudget: 60 });
    expect(screen.getByTestId('trails-empty')).toBeInTheDocument();
    expect(time).toHaveFocus();
    // Back to any time, the list is still empty until the trails are found again.
    rerenderWith({ cards: [], trailCount: 0, timeBudget: 'any' });
    expect(time).toHaveFocus();
    rerenderWith({ cards, timeBudget: 90 });
    expect(screen.getAllByTestId('trail-card')).toHaveLength(2);
    expect(time).toHaveFocus();
  });

  it('announces the count from one region, whatever the time and the filters leave', () => {
    const { cards, rerenderWith } = renderList({ pending: true });
    const count = within(screen.getByRole('heading')).getByRole('status');
    // "Updating…" stays outside, or every change would be read twice.
    expect(count).toHaveTextContent(/^2 trails$/);
    rerenderWith({ cards: cards.slice(1), filters: ['short'] });
    expect(count).toHaveTextContent('1 of 2 trails');
    rerenderWith({ cards: [], trailCount: 1, filters: ['short'] });
    expect(count).toHaveTextContent('0 of 1 trail');
    rerenderWith({ cards: [], trailCount: 0 });
    expect(count).toHaveTextContent('0 trails');
    expect(count).toBeInTheDocument();
  });

  it('says when the filters leave nothing', () => {
    renderList({ cards: [] });
    expect(
      screen.getByText('No trail matches these filters.'),
    ).toBeInTheDocument();
  });

  it('says how to get trails when the settings find none', () => {
    const { onOpenSettings } = renderList({ cards: [], trailCount: 0 });
    expect(
      screen.getByRole('heading', { name: '0 trails' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/No power trails with the current settings/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open settings' }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('shows that the trails are being recomputed', () => {
    renderList({ cards: [], trailCount: 0, pending: true });
    expect(screen.getByText('Updating…')).toBeInTheDocument();
  });

  it('marks a list being recomputed as busy', () => {
    renderList({ pending: true });
    expect(screen.getByTestId('trail-list')).toHaveAttribute(
      'aria-busy',
      'true',
    );
    expect(screen.getByText('Updating…')).toBeInTheDocument();
  });
});
