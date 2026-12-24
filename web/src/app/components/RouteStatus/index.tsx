'use client';

import { useI18n } from '../../i18n/useI18n';
import type { RouteCheck } from '../../useWalkingDistances';

// FOSSGIS's routing policy asks every user of the server to show this link.
const FIX_THE_MAP_URL = 'https://www.openstreetmap.org/fixthemap';

function statusText(
  { t, tCount }: ReturnType<typeof useI18n>,
  check: Exclude<RouteCheck, { status: 'off' }>,
): string {
  switch (check.status) {
    case 'checking':
      return tCount('routes.checking', { count: check.remaining });
    case 'done':
      return t('routes.done');
    case 'unsaved':
      return t('routes.unsaved');
    case 'limited':
      return t('routes.limited');
    case 'failed':
      return t('routes.failed');
  }
}

/** How far the walking-route check has got, with the routing server's attribution; nothing while it is off. */
export function RouteStatus({ check }: { check: RouteCheck }) {
  const i18n = useI18n();
  if (check.status === 'off') return null;
  const checking = check.status === 'checking';
  const text = (
    <p data-testid="route-status-text" data-status={check.status}>
      {statusText(i18n, check)}
    </p>
  );
  return (
    <section
      data-testid="route-status"
      className="space-y-1 text-xs text-muted-foreground"
    >
      <div>
        {checking && text}
        {/* Always mounted and only for the outcome, so screen readers are not told every request. */}
        <div role="status">{!checking && text}</div>
      </div>
      <p>
        {i18n.t('routes.attribution')} ·{' '}
        <a
          href={FIX_THE_MAP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          {i18n.t('routes.fixMap')}
        </a>
      </p>
    </section>
  );
}
