'use client';

import { useId } from 'react';

import { useI18n } from '../../i18n/useI18n';

/** Opting in to the routing server, which takes effect at once. */
export function WalkingRoutes({
  enabled,
  onChange,
}: {
  enabled: boolean;
  onChange: (enabled: boolean) => void;
}) {
  const { t } = useI18n();
  const helpId = useId();
  return (
    <section className="space-y-1">
      <h3 className="text-sm font-semibold">{t('settings.routes.title')}</h3>
      <label className="flex min-h-11 items-center gap-2 text-sm low-desktop:min-h-9">
        <input
          type="checkbox"
          data-testid="walking-routes"
          checked={enabled}
          aria-describedby={helpId}
          onChange={(event) => onChange(event.currentTarget.checked)}
          className="h-5 w-5 accent-[var(--primary)]"
        />
        {t('settings.routes.toggle')}
      </label>
      <p id={helpId} className="text-xs text-muted-foreground">
        {t('settings.routes.help')}
      </p>
    </section>
  );
}
