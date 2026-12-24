'use client';

import { useI18n } from '../../i18n/useI18n';
import { formatClockTime } from '../../lib/format/dates';
import type { Coordinates } from '../../lib/geocache/types';
import {
  nextDaylightStart,
  walkLight,
  walksInDark,
  type WalkLight,
} from '../../lib/ui-logic/daylight';
import { useNow } from '../../useBrowserState';
import { Icon } from '../Icon';
import type { Translate } from '../labels';

// Often enough for the time back to follow the clock.
const CLOCK_TICK_MS = 60_000;

function message(
  t: Translate,
  light: WalkLight,
  { back, clock }: { back: string; clock: (atMs: number) => string },
): string {
  switch (light.kind) {
    case 'daylight':
      return t('detail.light.daylight', {
        back,
        sunset: clock(light.sunsetMs),
      });
    case 'ends-after-sunset':
      return t('detail.light.endsAfterSunset', {
        back,
        sunset: clock(light.sunsetMs),
      });
    case 'after-sunset':
      return t('detail.light.afterSunset', { sunset: clock(light.sunsetMs) });
    case 'before-sunrise':
      return t('detail.light.beforeSunrise', {
        sunrise: clock(light.sunriseMs),
      });
    case 'midnight-sun':
      return t('detail.light.midnightSun', { back });
    case 'polar-night':
      return t('detail.light.polarNight');
  }
}

/** When a walk started now gets back, against sunset at the trail, a warning when any of it is in the dark, and when to start to stay in daylight. */
export function Daylight({
  place,
  minutes,
}: {
  place: Coordinates;
  minutes: number;
}) {
  const { t, locale } = useI18n();
  const now = useNow(CLOCK_TICK_MS, true);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const clock = (atMs: number) => formatClockTime(atMs, { locale, timeZone });
  const light = walkLight({ startMs: now, minutes, place });
  const dark = walksInDark(light);
  const start = nextDaylightStart({ nowMs: now, minutes, place });
  return (
    <div
      className={`flex items-start gap-2 rounded-xl px-3 py-2 text-sm ${dark ? 'bg-warning-soft text-warning' : 'bg-muted'}`}
    >
      <Icon name={dark ? 'moon' : 'sun'} className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="space-y-1">
        <p data-testid="trail-daylight" data-dark={dark}>
          {message(t, light, { back: clock(now + minutes * 60_000), clock })}
        </p>
        {start && (
          <p data-testid="trail-daylight-start">
            {start.earliestMs <= now
              ? t('detail.light.startBy', { latest: clock(start.latestMs) })
              : t('detail.light.startBetween', {
                  earliest: clock(start.earliestMs),
                  latest: clock(start.latestMs),
                })}
          </p>
        )}
      </div>
    </div>
  );
}
