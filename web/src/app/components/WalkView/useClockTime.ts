'use client';

import { useI18n } from '../../i18n/useI18n';
import { formatClockTime } from '../../lib/format/dates';

/** Writes a moment as a time of day in the device's time zone. */
export function useClockTime(): (atMs: number) => string {
  const { locale } = useI18n();
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (atMs) => formatClockTime(atMs, { locale, timeZone });
}
