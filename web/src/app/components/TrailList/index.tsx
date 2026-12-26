'use client';

import { useId, useState, type ReactNode } from 'react';

import { useI18n } from '../../i18n/useI18n';
import { formatDuration } from '../../lib/format/format';
import type { TrailCard as Card } from '../../lib/ui-logic/trailCards';
import {
  TIME_BUDGETS,
  TRAIL_FILTERS,
  TRAIL_SORTS,
  type TimeBudget,
  type TrailFilter,
  type TrailSort,
} from '../../lib/ui-logic/trailSort';
import { useNow } from '../../useBrowserState';
import type { Translate } from '../labels';
import { buttonClasses, CHIP_CLASSES } from '../ui/classes';
import { PositionNotice, type LocationStatus } from './PositionNotice';
import { TrailCard } from './TrailCard';

// Often enough for "after dark" to appear as sunset nears.
const CLOCK_TICK_MS = 60_000;

const SELECT_CLASSES =
  'min-h-11 shrink-0 rounded-xl bg-card px-3 text-sm ring-1 ring-inset ring-field-border focus:outline-2 focus:outline-primary';

const CONTROLS_CLASSES =
  'space-y-3 lg:flex lg:flex-wrap lg:items-start lg:gap-x-4 lg:gap-y-2 lg:space-y-0';

function sortLabel(t: Translate, sort: TrailSort): string {
  switch (sort) {
    case 'rate':
      return t('trails.sort.rate');
    case 'caches':
      return t('trails.sort.caches');
    case 'nearest':
      return t('trails.sort.nearest');
    case 'shortest':
      return t('trails.sort.shortest');
  }
}

function filterLabel(t: Translate, filter: TrailFilter): string {
  switch (filter) {
    case 'short':
      return t('trails.filter.short');
    case 'near':
      return t('trails.filter.near');
  }
}

interface TrailListProps {
  cards: readonly Card[];
  /** Trails before the filters, to tell "none found" from "none left by the filters". */
  trailCount: number;
  pending: boolean;
  sort: TrailSort;
  timeBudget: TimeBudget;
  filters: readonly TrailFilter[];
  /** "Nearest" and "near me" need the user's position. */
  locationStatus: LocationStatus;
  onNeedPosition: () => void;
  onSortChange: (sort: TrailSort) => void;
  onTimeBudgetChange: (budget: TimeBudget) => void;
  onFiltersChange: (filters: TrailFilter[]) => void;
  onSelect: (trailId: string) => void;
  onOpenSettings: () => void;
}

/** The number of trails, announced when it changes, beside whatever else the first row holds. */
function ListHeading({
  title,
  note = '',
  children,
}: {
  title: string;
  /** Beside the title, but never announced: it comes and goes with every change. */
  note?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h2 data-testid="trail-count" className="text-base font-semibold">
        <span role="status">{title}</span>
        {note && (
          <span className="ml-2 text-sm font-normal text-muted-foreground">
            {note}
          </span>
        )}
      </h2>
      {children}
    </div>
  );
}

/** How much time the user has: trails are cut to walks that fit it. */
function TimeBudgetSelect({
  timeBudget,
  onChange,
}: {
  timeBudget: TimeBudget;
  onChange: (budget: TimeBudget) => void;
}) {
  const { t, locale } = useI18n();
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {t('trails.time.label')}
      </label>
      <select
        id={id}
        data-testid="trail-time"
        value={String(timeBudget)}
        onChange={(event) => {
          const value = event.currentTarget.value;
          // The select offers only these values.
          onChange(TIME_BUDGETS.find((each) => String(each) === value)!);
        }}
        className={SELECT_CLASSES}
      >
        {TIME_BUDGETS.map((each) => (
          <option key={each} value={String(each)}>
            {each === 'any'
              ? t('trails.time.any')
              : formatDuration(each, locale)}
          </option>
        ))}
      </select>
    </div>
  );
}

/** The ranked trails with sorting and quick filters; the list alternative to the map. */
export function TrailList({
  cards,
  trailCount,
  pending,
  sort,
  timeBudget,
  filters,
  locationStatus,
  onNeedPosition,
  onSortChange,
  onTimeBudgetChange,
  onFiltersChange,
  onSelect,
  onOpenSettings,
}: TrailListProps) {
  const { t, tCount } = useI18n();
  const sortId = useId();
  const now = useNow(CLOCK_TICK_MS, true);
  // Once used, the time stays, even at "any" without a trail: taken away, it would drop the focus on it.
  const [timeUsed, setTimeUsed] = useState(false);
  const changeTime = (budget: TimeBudget) => {
    setTimeUsed(true);
    onTimeBudgetChange(budget);
  };
  const wantsPosition = sort === 'nearest' || filters.includes('near');
  const askForPosition = () => {
    if (locationStatus !== 'located') onNeedPosition();
  };
  const changeSort = (next: TrailSort) => {
    if (next === 'nearest') askForPosition();
    onSortChange(next);
  };
  const toggle = (filter: TrailFilter) => {
    if (filters.includes(filter)) {
      onFiltersChange(filters.filter((each) => each !== filter));
      return;
    }
    if (filter === 'near') askForPosition();
    onFiltersChange([...filters, filter]);
  };

  const emptyMessage = () => {
    if (pending) return t('trails.updating');
    return timeBudget === 'any' ? t('trails.none') : t('trails.noneInTime');
  };

  const title =
    cards.length < trailCount
      ? tCount('trails.titleFiltered', {
          shown: cards.length,
          count: trailCount,
        })
      : tCount('trails.title', { count: trailCount });

  // The keyed heading and controls, with the time select in them, stay mounted between the two trees: one is announced, the other keeps focus.
  if (trailCount === 0) {
    return (
      <section
        data-testid="trail-list"
        className="space-y-3 rounded-2xl bg-card p-4 text-sm shadow-soft"
      >
        <ListHeading key="heading" title={title} />
        <p data-testid="trails-empty" className="text-muted-foreground">
          {emptyMessage()}
        </p>
        {(timeBudget !== 'any' || timeUsed) && (
          <div key="controls" className={CONTROLS_CLASSES}>
            <TimeBudgetSelect
              key="time"
              timeBudget={timeBudget}
              onChange={changeTime}
            />
          </div>
        )}
        <button
          type="button"
          onClick={onOpenSettings}
          data-testid="trails-open-settings"
          className={buttonClasses('secondary')}
        >
          {t('trails.openSettings')}
        </button>
      </section>
    );
  }

  return (
    <section data-testid="trail-list" aria-busy={pending} className="space-y-3">
      <ListHeading
        key="heading"
        title={title}
        note={pending ? t('trails.updating') : ''}
      >
        <label htmlFor={sortId} className="sr-only">
          {t('trails.sort.label')}
        </label>
        <select
          id={sortId}
          data-testid="trail-sort"
          value={sort}
          onChange={(event) =>
            changeSort(event.currentTarget.value as TrailSort)
          }
          className={SELECT_CLASSES}
        >
          {TRAIL_SORTS.map((each) => (
            <option key={each} value={each}>
              {sortLabel(t, each)}
            </option>
          ))}
        </select>
      </ListHeading>
      <div key="controls" className={CONTROLS_CLASSES}>
        <TimeBudgetSelect
          key="time"
          timeBudget={timeBudget}
          onChange={changeTime}
        />
        <div>
          <div
            role="group"
            aria-label={t('trails.filter.label')}
            className="flex flex-wrap gap-2"
          >
            {TRAIL_FILTERS.map((filter) => (
              <button
                key={filter}
                type="button"
                aria-pressed={filters.includes(filter)}
                data-testid={`trail-filter-${filter}`}
                onClick={() => toggle(filter)}
                className={CHIP_CLASSES}
              >
                {filterLabel(t, filter)}
              </button>
            ))}
          </div>
          <PositionNotice
            status={wantsPosition ? locationStatus : 'located'}
            onNeedPosition={onNeedPosition}
          />
        </div>
      </div>
      {cards.length === 0 ? (
        <p className="rounded-2xl bg-card p-4 text-sm text-muted-foreground shadow-soft">
          {t('trails.noneFiltered')}
        </p>
      ) : (
        <ol className="grid grid-cols-1 gap-2 xl:grid-cols-2">
          {cards.map((card) => (
            <li key={card.trail.id}>
              <TrailCard
                card={card}
                now={now}
                onSelect={() => onSelect(card.trail.id)}
              />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
