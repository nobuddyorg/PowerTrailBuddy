import type { Geocache } from './types';

export type CacheHealth =
  'ok' | 'disabled' | 'dnf-streak' | 'needs-maintenance';

/** The listing's own flag, or a request with nothing but a DNF after it: a DNF of the same day can come first. */
function needsMaintenance({ needsMaintenance, recentLogs }: Geocache): boolean {
  const [newest, previous] = recentLogs;
  return (
    needsMaintenance === true ||
    newest?.type === 'maintenance' ||
    (newest?.type === 'dnf' && previous?.type === 'maintenance')
  );
}

/** A warning sign from the file: disabled, the two newest logs both DNFs, or maintenance asked for. */
export function cacheHealth(cache: Geocache): CacheHealth {
  if (!cache.available) return 'disabled';
  const [newest, previous] = cache.recentLogs;
  if (newest?.type === 'dnf' && previous?.type === 'dnf') return 'dnf-streak';
  if (needsMaintenance(cache)) return 'needs-maintenance';
  return 'ok';
}
