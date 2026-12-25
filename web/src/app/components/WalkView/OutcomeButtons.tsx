'use client';

import { useI18n } from '../../i18n/useI18n';
import type { WalkOutcome } from '../../lib/walk/walk';
import { Icon } from '../Icon';
import { buttonClasses } from '../ui/classes';
import { useSettling } from './useSettling';

// Below the pane's bottom edge by its own padding, so the bar sits flush; not pinned where it would cover a phone held sideways.
const PINNED_BAR =
  'max-lg:[@media(min-height:30rem)]:sticky -bottom-4 z-10 max-lg:-mx-4 max-lg:border-t max-lg:border-border max-lg:bg-background max-lg:px-4 max-lg:py-2';

// Three to a row: side by side, a German label would squeeze its icon away on a phone.
const SMALL_BUTTON = 'px-1! max-sm:flex-col max-sm:gap-0.5 max-sm:text-xs';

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
  const { settling, settle } = useSettling();
  // Its own moment, as an accidental Found is taken back at once.
  const { settling: undoSettling, settle: settleUndo } = useSettling();
  const record = (outcome: WalkOutcome) => {
    if (settling) return;
    onRecord(outcome);
    settle();
  };
  const undo = () => {
    if (undoSettling) return;
    onUndo();
    settleUndo();
    // The pane scrolls to the cache taken up again, which can bring Found under the finger.
    settle();
  };
  return (
    // The attribute lifts a toast above the bar.
    <div data-pinned-bar className={`grid grid-cols-3 gap-2 ${PINNED_BAR}`}>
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
        className={buttonClasses('secondary', SMALL_BUTTON)}
      >
        <Icon name="dnf" />
        {t('walk.dnf')}
      </button>
      <button
        type="button"
        onClick={() => record('skipped')}
        aria-disabled={settling}
        data-testid="walk-skip"
        className={buttonClasses('secondary', SMALL_BUTTON)}
      >
        <Icon name="skip" />
        {t('walk.skip')}
      </button>
      <button
        type="button"
        onClick={undo}
        disabled={!canUndo}
        aria-disabled={undoSettling}
        data-testid="walk-undo"
        className={buttonClasses('ghost', SMALL_BUTTON)}
      >
        <Icon name="undo" />
        {t('walk.undo')}
      </button>
    </div>
  );
}
