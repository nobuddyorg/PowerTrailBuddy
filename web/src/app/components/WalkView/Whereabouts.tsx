'use client';

import { useI18n } from '../../i18n/useI18n';
import { compassPoint } from '../../lib/format/compass';
import { formatDistance, formatDuration } from '../../lib/format/format';
import { isStaleFix } from '../../lib/ui-logic/walkStats';
import type { GeolocationState } from '../../useGeolocation';
import { Icon } from '../Icon';
import { directionName } from '../labels';
import { Compass } from './Compass';
import type { Guide } from './useWalkGuide';

type Located = Extract<GeolocationState, { status: 'located' }>;

const MILLISECONDS_PER_MINUTE = 60_000;

/** How far off the position may be; once the fix is old, how old instead. */
function FixQuality({ location, now }: { location: Located; now: number }) {
  const { t, locale } = useI18n();
  const { accuracyMeters, fixedAt } = location;
  const stale = isStaleFix({ fixedAt, now });
  return (
    <p
      data-testid="walk-fix"
      className={`text-xs ${stale ? 'font-medium text-warning' : 'text-muted-foreground'}`}
    >
      {stale
        ? t('walk.fixAge', {
            duration: formatDuration(
              (now - fixedAt) / MILLISECONDS_PER_MINUTE,
              locale,
            ),
          })
        : t('walk.accuracy', {
            accuracy: formatDistance(accuracyMeters, locale),
          })}
    </p>
  );
}

/** Distance and direction to the next cache, or why there is none. */
export function Whereabouts({
  guide,
  location,
  now,
}: {
  guide: Guide;
  location: GeolocationState;
  now: number;
}) {
  const { t, locale } = useI18n();
  if (guide.status === 'guiding') {
    return (
      <div className="flex min-h-32 items-start gap-4">
        <Compass
          bearing={guide.bearing}
          heading={guide.heading}
          close={guide.close}
        />
        <div className="min-w-0 flex-1 space-y-1">
          <p
            data-testid="walk-distance"
            className="text-4xl font-extrabold tabular-nums tracking-tight"
          >
            {formatDistance(guide.distanceMeters, locale)}
          </p>
          <p className="text-sm font-medium">
            {t('walk.direction', {
              direction: directionName(t, compassPoint(guide.bearing)),
              degrees: Math.round(guide.bearing),
            })}
          </p>
          {/* Always mounted, so screen readers announce what appears in it. */}
          <div role="status">
            {guide.close && (
              <p
                data-testid="walk-close"
                className="flex items-center gap-1.5 rounded-lg bg-accent px-2 py-1 text-xs font-bold text-accent-foreground"
              >
                <Icon name="sparkle" className="h-4 w-4 shrink-0" />
                {t('walk.close')}
              </p>
            )}
          </div>
          {location.status === 'located' && (
            <FixQuality location={location} now={now} />
          )}
        </div>
      </div>
    );
  }
  const blocked = location.status === 'denied';
  const missing = location.status === 'unavailable';
  return (
    <p
      data-testid="walk-location"
      className="rounded-xl bg-muted px-3 py-3 text-center text-sm"
    >
      {blocked && t('location.denied')}
      {missing && t('location.unavailable')}
      {!blocked && !missing && t('location.waiting')}
    </p>
  );
}
