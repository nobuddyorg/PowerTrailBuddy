'use client';

import { useEffect, useRef, useState } from 'react';

import { useI18n } from '../../i18n/useI18n';
import { formatDuration, formatRate } from '../../lib/format/format';
import { DRAFTS_UPLOAD_URL } from '../../lib/navigation/links';
import { paceKnown, visitEntries } from '../../lib/ui-logic/walkStats';
import type { Coordinates, Geocache } from '../../lib/geocache/types';
import type { WalkPace, WalkProgress, WalkState } from '../../lib/walk/walk';
import { ConfirmDialog } from '../ConfirmDialog';
import { FieldNotesExport } from '../FieldNotesExport';
import { Icon } from '../Icon';
import { buttonClasses } from '../ui/classes';
import { useFocusOnMount } from '../ui/focus';
import { useSettling } from './useSettling';
import { WayBackLink } from './WayBackLink';

interface WalkSummaryProps {
  walk: WalkState;
  /** The walk's caches still imported, in walking order. */
  caches: readonly Geocache[];
  position?: Coordinates;
  progress: WalkProgress;
  pace: WalkPace;
  /** Caches still open: the walk was finished early and can be taken up again. */
  canResume: boolean;
  /** Skipped caches still imported, to fetch on the way back. */
  skippedCount: number;
  /** Something was recorded, so the last outcome can be taken back from here too. */
  canUndo: boolean;
  onResume: () => void;
  onReopenSkipped: () => void;
  onUndo: () => void;
  onDone: () => void;
}

/** The end of a walk: what it came to, the field notes to log it all at once, and sharing. */
export function WalkSummary({
  walk,
  caches,
  position,
  progress,
  pace,
  canResume,
  skippedCount,
  canUndo,
  onResume,
  onReopenSkipped,
  onUndo,
  onDone,
}: WalkSummaryProps) {
  const { t, tCount, locale } = useI18n();
  const titleRef = useRef<HTMLHeadingElement>(null);
  useFocusOnMount(titleRef);
  const outcomeRef = useRef<HTMLDivElement>(null);
  // Scrolled down to the last cache's hint, the walker sees how the walk ended.
  useEffect(() => {
    outcomeRef.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  // The buttons come up where Found was: a double tap on the last cache must not share, undo or leave the walk.
  const { settling } = useSettling();
  const entries = visitEntries(walk);
  // Done caches come first; with none done, nothing says where the walk began.
  const start = canUndo ? caches[0] : undefined;
  const [notesSaved, setNotesSaved] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // The times and DNFs exist only in the walk, and it goes when it ends.
  const leave = () => {
    if (entries.length === 0 || notesSaved) onDone();
    else setConfirming(true);
  };
  const counts = {
    found: progress.found,
    total: progress.total,
    duration: formatDuration(pace.elapsedMinutes, locale),
  };
  const text = paceKnown(pace)
    ? t('summary.shareText', {
        ...counts,
        rate: formatRate(pace.cachesPerHour, locale),
      })
    : t('summary.shareTextShort', counts);

  const share = () => {
    // A dismissed share sheet rejects; that is the user's choice, not an error.
    navigator.share({ title: t('brand.name'), text }).catch(() => {});
  };

  return (
    <section
      data-testid="walk-summary"
      aria-labelledby="walk-summary-title"
      className="space-y-4"
    >
      <div
        ref={outcomeRef}
        className="flex flex-col items-center gap-2 pt-2 text-center"
      >
        <span className="grid h-14 w-14 place-items-center rounded-full bg-primary-soft text-primary">
          <Icon name="trophy" className="h-7 w-7" />
        </span>
        <h2
          ref={titleRef}
          id="walk-summary-title"
          data-testid="walk-summary-title"
          tabIndex={-1}
          className="text-xl font-bold outline-none"
        >
          {canResume ? t('summary.paused') : t('summary.title')}
        </h2>
        <p
          data-testid="walk-summary-text"
          className="text-sm text-muted-foreground"
        >
          {text}
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-center">
        <div className="rounded-xl bg-primary-soft px-3 py-2">
          <dt className="text-xs text-primary-strong">{t('summary.found')}</dt>
          <dd className="text-2xl font-extrabold text-primary-strong">
            {progress.found}
          </dd>
        </div>
        <div className="rounded-xl bg-muted px-3 py-2">
          <dt className="text-xs text-muted-foreground">{t('summary.dnf')}</dt>
          <dd className="text-2xl font-extrabold">{progress.dnf}</dd>
        </div>
      </dl>
      {start && (
        <div inert={settling}>
          <WayBackLink start={start} caches={caches} position={position} />
        </div>
      )}
      {entries.length > 0 && (
        <div
          inert={settling}
          className="space-y-2 rounded-2xl bg-card p-3 ring-1 ring-border/60"
        >
          <FieldNotesExport
            entries={entries}
            onSaved={() => setNotesSaved(true)}
          />
          <p className="text-xs text-muted-foreground">
            {t('summary.notesHelp')}{' '}
            <a
              href={DRAFTS_UPLOAD_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-primary underline"
            >
              {t('summary.notesLink')}
            </a>
          </p>
        </div>
      )}
      <div inert={settling} className="flex flex-wrap gap-2">
        {'share' in navigator && (
          <button
            type="button"
            onClick={share}
            className={buttonClasses('secondary', 'flex-1')}
          >
            <Icon name="share" />
            {t('summary.share')}
          </button>
        )}
        {canResume && (
          <button
            type="button"
            onClick={onResume}
            data-testid="walk-resume"
            className={buttonClasses('secondary', 'flex-1')}
          >
            <Icon name="walk" />
            {t('summary.resume')}
          </button>
        )}
        {!canResume && skippedCount > 0 && (
          <button
            type="button"
            onClick={onReopenSkipped}
            data-testid="walk-skipped"
            className={buttonClasses('secondary', 'flex-1')}
          >
            <Icon name="walk" />
            {tCount('summary.skipped', { count: skippedCount })}
          </button>
        )}
        {!canResume && canUndo && (
          <button
            type="button"
            onClick={onUndo}
            data-testid="summary-undo"
            className={buttonClasses('secondary', 'flex-1')}
          >
            <Icon name="undo" />
            {t('walk.undo')}
          </button>
        )}
        <button
          type="button"
          onClick={leave}
          data-testid="walk-done"
          className={buttonClasses('soft', 'flex-1')}
        >
          <Icon name="list" />
          {t('summary.done')}
        </button>
      </div>
      {confirming && (
        <ConfirmDialog
          title={t('summary.leave.title')}
          message={t('summary.leave.message')}
          confirmLabel={t('summary.leave.confirm')}
          onConfirm={onDone}
          onCancel={() => setConfirming(false)}
        />
      )}
    </section>
  );
}
