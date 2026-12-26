'use client';

import { useI18n } from '../../i18n/useI18n';
import { POCKET_QUERY_URL } from '../../lib/navigation/links';
import { Icon, type IconName } from '../Icon';

function Step({
  number,
  icon,
  title,
  children,
}: {
  number: number;
  icon: IconName;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex gap-3 rounded-2xl bg-card p-4 shadow-soft low-desktop:p-3 ring-1 ring-border/60">
      <span className="relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">
        <Icon name={icon} className="h-6 w-6" />
        <span
          aria-hidden="true"
          className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-accent text-[11px] font-bold text-white"
        >
          {number}
        </span>
      </span>
      <div className="space-y-1 text-sm">
        <h3 className="text-base font-semibold">{title}</h3>
        {children}
      </div>
    </li>
  );
}

/** How to get a Pocket Query into the app, side by side in a wide `@container`; the import button belongs right below it. */
export function PocketQuerySteps() {
  const { t } = useI18n();
  return (
    <ol className="grid gap-3 @3xl:grid-cols-3 @3xl:gap-6">
      <Step number={1} icon="search" title={t('empty.step1.title')}>
        <p>{t('empty.step1.text')}</p>
        <a
          href={POCKET_QUERY_URL}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="pocket-queries-link"
          className="inline-flex min-h-11 items-center gap-1 font-semibold text-primary underline"
        >
          {t('empty.step1.link')}
          <Icon name="external" className="h-4 w-4" />
        </a>
      </Step>
      <Step number={2} icon="download" title={t('empty.step2.title')}>
        <p>{t('empty.step2.text')}</p>
      </Step>
      <Step number={3} icon="upload" title={t('empty.step3.title')}>
        <p>{t('empty.step3.text')}</p>
      </Step>
    </ol>
  );
}
