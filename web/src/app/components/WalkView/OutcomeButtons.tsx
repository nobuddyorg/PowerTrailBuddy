'use client';

import { useEffect, useState } from 'react';

import { useI18n } from '../../i18n/useI18n';
import type { WalkOutcome } from '../../lib/walk/walk';
import { Icon } from '../Icon';
import { buttonClasses } from '../ui/classes';

/** After an outcome the same button logs the next cache, so a second tap within this is taken for a bounce. */
const SETTLE_MS = 600;

// Below the pane's bottom edge by its own padding, so the bar sits flush; not pinned where it would cover a phone held sideways.
const PINNED_BAR =
  'max-lg:[@media(min-height:30rem)]:sticky -bottom-4 z-10 max-lg:-mx-4 max-lg:border-t max-lg:border-border max-lg:bg-background max-lg:px-4 max-lg:py-2';

interface OutcomeButtonsProps {
  canUndo: boolean;
  onRecord: (outcome: WalkOutcome) => void;
  onUndo: () => void;
}

/** Found, not found, skip and undo: on a phone always in reach at the bottom of the screen. */
export function OutcomeButtons({
  canUndo,
  onRecord,
  onUndo,
}: OutcomeButtonsProps) {
  const { t } = useI18n();
  const [settling, setSettling] = useState(false);
  useEffect(() => {
    if (!settling) return;
    const timer = window.setTimeout(() => setSettling(false), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [settling]);
  const record = (outcome: WalkOutcome) => {
    if (settling) return;
    onRecord(outcome);
    setSettling(true);
  };
  return (
    <div className={`grid grid-cols-3 gap-2 ${PINNED_BAR}`}>
      <button
        type="button"
        onClick={() => record('found')}
        // Not `disabled`, which would drop the focus.
        aria-disabled={settling}
        data-testid="walk-found"
        className={buttonClasses('primary', 'col-span-3 min-h-14 text-base')}
      >
        <Icon name="check" className="h-6 w-6" />
        {t('walk.found')}
      </button>
      <button
        type="button"
        onClick={() => record('dnf')}
        aria-disabled={settling}
        data-testid="walk-dnf"
        className={buttonClasses('secondary', 'px-2!')}
      >
        <Icon name="dnf" />
        {t('walk.dnf')}
      </button>
      <button
        type="button"
        onClick={() => record('skipped')}
        aria-disabled={settling}
        data-testid="walk-skip"
        className={buttonClasses('secondary', 'px-2!')}
      >
        <Icon name="skip" />
        {t('walk.skip')}
      </button>
      <button
        type="button"
        onClick={onUndo}
        disabled={!canUndo}
        data-testid="walk-undo"
        className={buttonClasses('ghost', 'px-2!')}
      >
        <Icon name="undo" />
        {t('walk.undo')}
      </button>
    </div>
  );
}
