'use client';

import { useMemo } from 'react';

import { useI18n } from '../../i18n/useI18n';
import { buildTrailGpx, trailGpxFileName } from '../../lib/export/trailGpx';
import { formatCoordinates } from '../../lib/format/coordinates';
import {
  formatDistance,
  formatDuration,
  formatRate,
} from '../../lib/format/format';
import type { Coordinates } from '../../lib/geocache/types';
import { appleMapsUrl, geoUri } from '../../lib/navigation/links';
import { distanceMeters } from '../../lib/trails/geo';
import { distanceToTrail, nearestStart } from '../../lib/trails/nearby';
import {
  pickupsFor,
  withPickups,
  type PickupInput,
} from '../../lib/trails/pickups';
import type { Trail } from '../../lib/trails/types';
import { nearestParking } from '../../lib/ui-logic/parking';
import { seriesName } from '../../lib/ui-logic/seriesName';
import { healthSummary } from '../../lib/ui-logic/trailCards';
import { useApplePlatform } from '../../useBrowserState';
import type { WalkStart } from '../../useWalkActions';
import { Icon } from '../Icon';
import type { TrailPlan } from '../MainView/useTrailPlans';
import { trailColor } from '../Map/content';
import { useToast } from '../Toast/ToastProvider';
import { buttonClasses, CHIP_CLASSES } from '../ui/classes';
import { downloadFile } from '../ui/download';
import { CacheRow } from './CacheRow';
import { Daylight } from './Daylight';
import { Pickups } from './Pickups';

interface TrailDetailProps {
  trail: Trail;
  rank: number;
  position?: Coordinates;
  pickupInput: PickupInput;
  /** The direction and the pickups chosen, held above so looking at a cache does not lose them. */
  plan: TrailPlan;
  onPlanChange: (plan: TrailPlan) => void;
  onBack: () => void;
  onStartWalk: (start: WalkStart) => void;
  onOpenCache: (code: string) => void;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-base font-bold">{value}</dd>
    </div>
  );
}

/** One trail in full: its numbers, where to park, which way round, its caches in order, and the walk. */
export function TrailDetail({
  trail,
  rank,
  position,
  pickupInput,
  plan,
  onPlanChange,
  onBack,
  onStartWalk,
  onOpenCache,
}: TrailDetailProps) {
  const { t, tCount, locale } = useI18n();
  const toast = useToast();
  const navigateUrl = useApplePlatform() ? appleMapsUrl : geoUri;
  const { reversed, added } = plan;
  const caches = useMemo(
    () => (reversed ? [...trail.caches].reverse() : trail.caches),
    [trail, reversed],
  );
  const pickups = useMemo(
    () => pickupsFor(trail, pickupInput),
    [trail, pickupInput],
  );
  const walk = useMemo(
    () =>
      withPickups(trail, {
        ...pickupInput,
        pickups: pickups.filter((pickup) => added.has(pickup.cache.code)),
      }),
    [trail, pickups, added, pickupInput],
  );
  const toggle = (code: string) => {
    const next = new Set(added);
    if (!next.delete(code)) next.add(code);
    onPlanChange({ ...plan, added: next });
  };
  const parking = nearestParking(caches, caches[0]);
  const { maxGapMeters } = pickupInput.settings;
  const nearest = position
    ? nearestStart(trail, { position, maxGapMeters })
    : undefined;
  const { dnfStreak, needsMaintenance } = healthSummary(trail);
  const doubtfulCount = dnfStreak + needsMaintenance;
  const series = useMemo(() => seriesName(trail.caches), [trail]);
  const title = t('trails.name', { rank });

  const exportGpx = () => {
    downloadFile({
      name: trailGpxFileName(trail),
      data: buildTrailGpx(
        // Reversed as a whole, as the walk is.
        {
          ...trail,
          caches: reversed ? [...walk.caches].reverse() : [...walk.caches],
        },
        `PowerTrailBuddy – ${title}`,
      ),
      type: 'application/gpx+xml',
    });
    toast.show(t('toast.gpxSaved'));
  };

  return (
    <article
      data-testid="trail-detail"
      aria-labelledby="trail-detail-title"
      className="space-y-4"
    >
      <header className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          aria-label={t('common.back')}
          data-testid="trail-back"
          className="grid h-11 w-11 place-items-center rounded-xl hover:bg-muted"
        >
          <Icon name="back" />
        </button>
        <span
          aria-hidden="true"
          className="grid h-9 w-9 place-items-center rounded-full text-sm font-bold text-white"
          style={{ background: trailColor(rank) }}
        >
          {rank}
        </span>
        <div className="min-w-0 flex-1">
          <h2
            id="trail-detail-title"
            data-testid="trail-detail-title"
            data-view-heading
            tabIndex={-1}
            className="text-xl font-bold outline-none"
          >
            {title}
          </h2>
          {series && (
            <p
              data-testid="trail-series"
              className="truncate text-sm text-muted-foreground"
            >
              {series}
            </p>
          )}
        </div>
      </header>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-flow-col xl:grid-cols-none">
        <Stat
          label={t('detail.stat.caches')}
          value={String(trail.caches.length)}
        />
        <Stat
          label={t('detail.stat.rate')}
          value={t('trails.perHour', {
            rate: formatRate(trail.cachesPerHour, locale),
          })}
        />
        <Stat
          label={t('detail.stat.walk')}
          value={formatDistance(trail.walkMeters, locale)}
        />
        <Stat
          label={t('detail.stat.duration')}
          value={formatDuration(trail.durationMinutes, locale)}
        />
        <Stat
          label={t('detail.stat.shape')}
          value={
            trail.shape === 'line'
              ? t('trails.shape.line')
              : t('trails.shape.area')
          }
        />
        {position && (
          <Stat
            label={t('detail.stat.away')}
            value={formatDistance(distanceToTrail(trail, position), locale)}
          />
        )}
      </dl>

      {doubtfulCount > 0 && (
        <p className="flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning">
          <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
          {tCount('detail.doubtful', { count: doubtfulCount })}
        </p>
      )}

      <Daylight
        place={trail.center}
        minutes={trail.durationMinutes + walk.detourMinutes}
      />

      {parking && (
        <a
          href={navigateUrl(parking, t('detail.parkingLabel', { rank }))}
          data-testid="trail-parking"
          className="flex min-h-11 items-center gap-3 rounded-xl bg-card px-3 py-2 ring-1 ring-border hover:bg-muted"
        >
          <span
            aria-hidden="true"
            className="grid h-7 w-7 place-items-center rounded-md bg-blue-800 text-xs font-extrabold text-white"
          >
            P
          </span>
          <span className="flex-1 text-sm">
            <span className="block font-semibold">{t('detail.parking')}</span>
            <span className="block text-xs text-muted-foreground">
              {t('detail.parkingDistance', {
                distance: formatDistance(
                  distanceMeters(parking, caches[0]),
                  locale,
                ),
              })}
              {' · '}
              {formatCoordinates(parking)}
            </span>
          </span>
          <Icon name="navigate" className="h-5 w-5 text-primary" />
        </a>
      )}

      <div className="space-y-2">
        <button
          type="button"
          onClick={() => onStartWalk({ reversed, caches: walk.caches })}
          data-testid="start-walk"
          className={buttonClasses('primary', 'w-full text-base')}
        >
          <Icon name="walk" />
          {t('detail.startWalk')}
        </button>
        {nearest && (
          <button
            type="button"
            onClick={() =>
              onStartWalk({
                reversed,
                fromCode: nearest.code,
                caches: walk.caches,
              })
            }
            data-testid="start-nearest"
            className={buttonClasses('soft', 'w-full')}
          >
            <Icon name="flag" />
            {t(
              nearest.anywhere
                ? 'detail.startNearestCache'
                : 'detail.startNearest',
              { distance: formatDistance(nearest.meters, locale) },
            )}
          </button>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={reversed}
            data-testid="reverse-trail"
            onClick={() => onPlanChange({ ...plan, reversed: !reversed })}
            className={CHIP_CLASSES}
          >
            <Icon name="reverse" className="h-4 w-4" />
            {t('detail.reverse')}
          </button>
          <button
            type="button"
            onClick={exportGpx}
            data-testid="export-gpx"
            className={CHIP_CLASSES}
          >
            <Icon name="download" className="h-4 w-4" />
            {t('detail.exportGpx')}
          </button>
        </div>
      </div>

      <Pickups
        pickups={pickups}
        added={added}
        detour={walk}
        maxGapMeters={maxGapMeters}
        onToggle={toggle}
        onOpenCache={onOpenCache}
      />

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">{t('detail.cacheList')}</h3>
        <ol className="grid grid-cols-1 gap-1.5 xl:grid-cols-2 xl:items-start">
          {caches.map((cache, index) => (
            <CacheRow
              key={cache.code}
              cache={cache}
              position={index + 1}
              onOpenCache={onOpenCache}
            />
          ))}
        </ol>
      </section>
    </article>
  );
}
