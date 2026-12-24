// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TrailFilter, TrailSort } from '../../lib/ui-logic/trailSort';
import { renderWithI18n } from '../fixtures.test-support';
import type { LocationStatus } from './PositionNotice';
import { TrailList } from '.';

function renderList({
  locationStatus,
  sort = 'rate',
  filters = [],
}: {
  locationStatus: LocationStatus;
  sort?: TrailSort;
  filters?: TrailFilter[];
}) {
  const props = {
    cards: [],
    trailCount: 2,
    pending: false,
    sort,
    timeBudget: 'any' as const,
    filters,
    locationStatus,
    onNeedPosition: vi.fn(),
    onSortChange: vi.fn(),
    onTimeBudgetChange: vi.fn(),
    onFiltersChange: vi.fn(),
    onSelect: vi.fn(),
    onOpenSettings: vi.fn(),
  };
  const { rerender } = renderWithI18n(<TrailList {...props} />);
  return {
    ...props,
    rerenderWith: (status: LocationStatus) =>
      rerender(<TrailList {...props} locationStatus={status} />),
  };
}

const chooseSort = (value: TrailSort) =>
  fireEvent.change(screen.getByRole('combobox', { name: 'Sort trails' }), {
    target: { value },
  });
const notice = () => screen.getByTestId('trail-location');
const usePosition = () =>
  screen.queryByRole('button', { name: 'Use my position' });

beforeEach(() => localStorage.setItem('lang', 'en'));

describe('sorting and filtering by the position', () => {
  it('asks for the position when "near me" is turned on', () => {
    const { onNeedPosition, onFiltersChange } = renderList({
      locationStatus: 'idle',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Near me' }));
    expect(onNeedPosition).toHaveBeenCalledTimes(1);
    expect(onFiltersChange).toHaveBeenCalledWith(['near']);
  });

  it('asks for the position when "nearest" is chosen', () => {
    const { onNeedPosition, onSortChange } = renderList({
      locationStatus: 'denied',
    });
    chooseSort('nearest');
    expect(onNeedPosition).toHaveBeenCalledTimes(1);
    expect(onSortChange).toHaveBeenCalledWith('nearest');
  });

  it('asks for nothing when "near me" is turned off, or for a choice without a position', () => {
    const { onNeedPosition } = renderList({
      locationStatus: 'denied',
      filters: ['near'],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Near me' }));
    fireEvent.click(screen.getByRole('button', { name: '≤ 5 km' }));
    chooseSort('shortest');
    expect(onNeedPosition).not.toHaveBeenCalled();
  });

  it('asks for nothing once the position is known', () => {
    const { onNeedPosition } = renderList({ locationStatus: 'located' });
    fireEvent.click(screen.getByRole('button', { name: 'Near me' }));
    chooseSort('nearest');
    expect(onNeedPosition).not.toHaveBeenCalled();
  });

  it.each([
    ['waiting', 'Finding your position…'],
    ['denied', /Location access is blocked/],
    ['unavailable', 'Your position is not available right now.'],
  ] as const)('says why it has no effect while %s', (status, text) => {
    renderList({ locationStatus: status, filters: ['near'] });
    expect(notice()).toHaveTextContent(text);
    expect(usePosition()).not.toBeInTheDocument();
  });

  it('stays quiet while neither needs the position', () => {
    renderList({ locationStatus: 'denied' });
    expect(notice()).toBeEmptyDOMElement();
    expect(usePosition()).not.toBeInTheDocument();
  });

  it('offers the position for a "nearest" kept from an earlier visit, never asking by itself', () => {
    const { onNeedPosition, rerenderWith } = renderList({
      locationStatus: 'idle',
      sort: 'nearest',
    });
    expect(onNeedPosition).not.toHaveBeenCalled();
    fireEvent.click(usePosition()!);
    expect(onNeedPosition).toHaveBeenCalledTimes(1);

    rerenderWith('waiting');
    expect(usePosition()).not.toBeInTheDocument();
    // The button is gone; focus stays in its place rather than falling back to the page.
    expect(notice()).toHaveFocus();
    rerenderWith('located');
    expect(notice()).toBeEmptyDOMElement();
  });
});
