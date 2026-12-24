'use client';

import { useI18n } from '../../i18n/useI18n';
import { ImportSummary, type ImportSummaryProps } from '../ImportSummary';

/** Over the screen, not above it: the map would jump as an import starts and again as it ends. */
function Progress() {
  const { t } = useI18n();
  return (
    <div
      data-testid="import-progress"
      className="pointer-events-none absolute inset-x-0 top-0 z-[1100] flex items-center gap-3 border-b border-primary/20 bg-primary-soft px-4 py-3 text-sm font-medium text-primary-strong"
    >
      <span
        aria-hidden="true"
        className="h-5 w-5 rounded-full border-2 border-primary border-t-transparent motion-safe:animate-spin"
      />
      {t('import.importing')}
    </div>
  );
}

interface ImportStatusProps extends Omit<ImportSummaryProps, 'summary'> {
  showProgress: boolean;
  summary: ImportSummaryProps['summary'] | undefined;
}

/** That an import runs, then what it read; the region is always there, since a screen reader may miss one that arrives with its text. */
export function ImportStatus({
  showProgress,
  summary,
  onDismiss,
}: ImportStatusProps) {
  return (
    <div role="status" data-testid="import-status" className="relative">
      {showProgress && <Progress />}
      {summary && <ImportSummary summary={summary} onDismiss={onDismiss} />}
    </div>
  );
}
