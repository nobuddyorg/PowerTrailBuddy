'use client';

import { useI18n } from '../../i18n/useI18n';
import type { Coordinates } from '../../lib/geocache/types';
import { walkLight } from '../../lib/ui-logic/daylight';
import { Icon } from '../Icon';
import { useClockTime } from './useClockTime';

/** Whether the rest of the walk ends before sunset; nothing once it is dark, which the walker can see. */
export function WalkDaylight({
  now,
  remainingMinutes,
  place,
}: {
  now: number;
  remainingMinutes: number;
  place: Coordinates;
}) {
  const { t } = useI18n();
  const clock = useClockTime();
  const light = walkLight({ startMs: now, minutes: remainingMinutes, place });
  if (light.kind !== 'daylight' && light.kind !== 'ends-after-sunset')
    return null;
  const late = light.kind === 'ends-after-sunset';
  const sunset = clock(light.sunsetMs);
  return (
    <p
      data-testid="walk-daylight"
      data-late={late}
      className={`flex items-start gap-2 rounded-xl px-3 py-2 text-sm ${late ? 'bg-warning-soft text-warning' : 'bg-muted'}`}
    >
      <Icon name={late ? 'moon' : 'sun'} className="mt-0.5 h-4 w-4 shrink-0" />
      {late
        ? t('walk.light.late', {
            back: clock(now + remainingMinutes * 60_000),
            sunset,
          })
        : t('walk.light.before', { sunset })}
    </p>
  );
}
