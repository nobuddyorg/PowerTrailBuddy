'use client';

import { useI18n } from '../../i18n/useI18n';
import { compassPoint } from '../../lib/format/compass';
import { formatCoordinates } from '../../lib/format/coordinates';
import { formatDistance } from '../../lib/format/format';
import type { Coordinates, Geocache } from '../../lib/geocache/types';
import { appleMapsUrl, geoUri } from '../../lib/navigation/links';
import { bearingDegrees, distanceMeters } from '../../lib/trails/geo';
import { CLOSE_METERS } from '../../lib/ui-logic/walkStats';
import { wayBack } from '../../lib/ui-logic/wayBack';
import { useApplePlatform } from '../../useBrowserState';
import { Icon } from '../Icon';
import { directionName } from '../labels';

/** From where a walk ended back to its start, in the user's navigation app; nothing once the walker is there. */
export function WayBackLink({
  start,
  caches,
  position,
}: {
  start: Coordinates;
  caches: readonly Geocache[];
  position?: Coordinates;
}) {
  const { t, locale } = useI18n();
  const navigateUrl = useApplePlatform() ? appleMapsUrl : geoUri;
  const { kind, place } = wayBack(start, caches);
  if (position && distanceMeters(position, place) < CLOSE_METERS) return null;
  const toParking = kind === 'parking';
  const label = toParking
    ? t('summary.wayBack.parkingLabel')
    : t('summary.wayBack.startLabel');
  return (
    <a
      href={navigateUrl(place, label)}
      data-testid="walk-way-back"
      className="flex min-h-11 items-center gap-3 rounded-xl bg-card px-3 py-2 ring-1 ring-border hover:bg-muted"
    >
      <Icon name="flag" className="h-5 w-5 text-primary" />
      <span className="flex-1 text-sm">
        <span className="block font-semibold">
          {toParking
            ? t('summary.wayBack.parking')
            : t('summary.wayBack.start')}
        </span>
        <span className="block text-xs text-muted-foreground">
          {position
            ? t('cache.away', {
                distance: formatDistance(
                  distanceMeters(position, place),
                  locale,
                ),
                direction: directionName(
                  t,
                  compassPoint(bearingDegrees(position, place)),
                ),
              })
            : formatCoordinates(place)}
        </span>
      </span>
      <Icon name="navigate" className="h-5 w-5 text-primary" />
    </a>
  );
}
