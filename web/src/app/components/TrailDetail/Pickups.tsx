'use client';

import { useI18n } from '../../i18n/useI18n';
import {
  formatDistance,
  formatDuration,
  formatRating,
} from '../../lib/format/format';
import type { Pickup } from '../../lib/trails/pickups';
import { Icon } from '../Icon';
import { cacheTypeLabel } from '../labels';
import { viewKey } from '../MainView/usePanel';
import { CHIP_CLASSES } from '../ui/classes';

interface PickupsProps {
  pickups: readonly Pickup[];
  /** Codes of the pickups the walk will fetch. */
  added: ReadonlySet<string>;
  /** Largest gap of the trail settings: how close a pickup is. */
  maxGapMeters: number;
  onToggle: (code: string) => void;
  onOpenCache: (code: string) => void;
}

/** Caches the settings keep off this trail but close to it, each to add to the walk at the cost it shows. */
export function Pickups({
  pickups,
  added,
  maxGapMeters,
  onToggle,
  onOpenCache,
}: PickupsProps) {
  const { t, tCount, locale } = useI18n();
  if (pickups.length === 0) return null;
  const chosen = pickups.filter((pickup) => added.has(pickup.cache.code));
  return (
    <section data-testid="trail-pickups" className="space-y-2">
      <h3 className="text-sm font-semibold">{t('detail.pickups.title')}</h3>
      <p className="text-xs text-muted-foreground">
        {t('detail.pickups.help', {
          distance: formatDistance(maxGapMeters, locale),
        })}
      </p>
      <ul className="space-y-1.5">
        {pickups.map(({ cache, detourMeters, detourMinutes }) => (
          <li
            key={cache.code}
            data-testid="trail-pickup"
            className="flex items-center gap-2 rounded-xl bg-card px-3 py-1.5 ring-1 ring-border/60"
          >
            <button
              type="button"
              onClick={() => onOpenCache(cache.code)}
              data-testid="trail-pickup-open"
              data-focus-key={viewKey({ kind: 'cache', code: cache.code })}
              className="min-h-11 min-w-0 flex-1 text-left"
            >
              <span className="block truncate text-sm font-semibold">
                {cache.name}
              </span>
              <span
                data-testid="trail-pickup-facts"
                className="block text-xs text-muted-foreground"
              >
                {[
                  cache.code,
                  cacheTypeLabel(t, cache.type),
                  t('cache.rating', {
                    difficulty: formatRating(cache.difficulty, locale),
                    terrain: formatRating(cache.terrain, locale),
                  }),
                  t('detail.pickups.detour', {
                    distance: formatDistance(detourMeters, locale),
                    duration: formatDuration(detourMinutes, locale),
                  }),
                ].join(' · ')}
              </span>
            </button>
            <button
              type="button"
              aria-pressed={added.has(cache.code)}
              aria-label={t('detail.pickups.add', { name: cache.name })}
              data-testid="trail-pickup-add"
              onClick={() => onToggle(cache.code)}
              className={CHIP_CLASSES}
            >
              <Icon
                name={added.has(cache.code) ? 'check' : 'plus'}
                className="h-4 w-4"
              />
              {added.has(cache.code)
                ? t('detail.pickups.added')
                : t('detail.pickups.addShort')}
            </button>
          </li>
        ))}
      </ul>
      {chosen.length > 0 && (
        <p data-testid="trail-pickups-summary" className="text-sm font-medium">
          {tCount('detail.pickups.summary', {
            count: chosen.length,
            distance: formatDistance(
              chosen.reduce((total, pickup) => total + pickup.detourMeters, 0),
              locale,
            ),
            duration: formatDuration(
              chosen.reduce((total, pickup) => total + pickup.detourMinutes, 0),
              locale,
            ),
          })}
        </p>
      )}
    </section>
  );
}
