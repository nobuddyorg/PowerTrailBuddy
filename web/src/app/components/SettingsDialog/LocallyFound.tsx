'use client';

import { useState } from 'react';

import { useI18n } from '../../i18n/useI18n';
import { ConfirmDialog } from '../ConfirmDialog';
import { buttonClasses } from '../ui/classes';

/** Forgets every cache marked found in the app, once confirmed. */
export function LocallyFound({
  count,
  onReset,
}: {
  count: number;
  onReset: () => void;
}) {
  const { t, tCount } = useI18n();
  const [confirming, setConfirming] = useState(false);
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{t('settings.locallyFound')}</h3>
      <button
        type="button"
        onClick={() => setConfirming(true)}
        data-testid="reset-locally-found"
        disabled={count === 0}
        className={buttonClasses('secondary')}
      >
        {tCount('settings.resetLocallyFound', { count })}
      </button>
      {confirming && (
        <ConfirmDialog
          title={t('settings.forget.title')}
          message={t('settings.forget.message')}
          confirmLabel={t('settings.forget.confirm')}
          onConfirm={() => {
            setConfirming(false);
            onReset();
          }}
          onCancel={() => setConfirming(false)}
        />
      )}
    </section>
  );
}
