'use client';

import { useI18n } from '../../i18n/useI18n';
import { Icon } from '../Icon';
import { ImportButton } from '../ImportButton';
import { PocketQuerySteps } from '../PocketQuerySteps';
import { buttonClasses } from '../ui/classes';

interface EmptyStateProps {
  importing: boolean;
  onImport: (files: File[]) => void;
  onTrySample: () => void;
}

/** The first run: what a power trail is, how to get a Pocket Query here, and a sample to try it with. */
export function EmptyState({
  importing,
  onImport,
  onTrySample,
}: EmptyStateProps) {
  const { t } = useI18n();
  return (
    <div
      data-testid="empty-state"
      className="mx-auto w-full max-w-2xl space-y-6 px-4 py-6"
    >
      <section className="space-y-2 text-center">
        <svg
          viewBox="0 0 240 80"
          aria-hidden="true"
          className="mx-auto h-20 w-60"
        >
          <path
            d="M10 66 C 50 10, 90 74, 130 36 S 200 12, 230 22"
            fill="none"
            stroke="var(--primary)"
            strokeWidth="4"
            strokeDasharray="2 10"
            strokeLinecap="round"
          />
          {[
            [10, 66],
            [52, 36],
            [92, 54],
            [130, 36],
            [176, 22],
            [230, 22],
          ].map(([x, y]) => (
            <circle
              key={`${x}-${y}`}
              cx={x}
              cy={y}
              r="7"
              fill="var(--primary)"
              stroke="white"
              strokeWidth="3"
            />
          ))}
          <circle
            cx="130"
            cy="36"
            r="10"
            fill="var(--accent-bright)"
            stroke="white"
            strokeWidth="3"
          />
        </svg>
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">
          {t('page.tagline')}
        </p>
        <h2
          data-testid="empty-title"
          className="text-2xl font-extrabold tracking-tight"
        >
          {t('empty.title')}
        </h2>
        <p className="text-muted-foreground">{t('empty.lead')}</p>
      </section>
      <PocketQuerySteps />
      <div className="flex flex-col gap-2 sm:flex-row">
        <ImportButton
          label={importing ? t('import.importing') : t('import.button')}
          onFiles={onImport}
          disabled={importing}
          className="flex-1 text-base"
        />
        <button
          type="button"
          onClick={onTrySample}
          disabled={importing}
          data-testid="try-sample"
          className={buttonClasses('secondary', 'flex-1')}
        >
          <Icon name="sparkle" />
          {t('empty.sample')}
        </button>
      </div>
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Icon name="hide" className="mt-0.5 h-4 w-4 shrink-0" />
        {t('empty.privacy')}
      </p>
    </div>
  );
}
