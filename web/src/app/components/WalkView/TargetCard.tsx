'use client';

import { useEffect, useRef } from 'react';

import { useI18n } from '../../i18n/useI18n';
import type { Geocache } from '../../lib/geocache/types';
import type { WalkOutcome } from '../../lib/walk/walk';
import type { GeolocationState } from '../../useGeolocation';
import { CacheFacts } from '../CacheDetails/CacheFacts';
import { CacheLinks } from '../CacheDetails/CacheLinks';
import { HealthBadge } from '../CacheDetails/HealthBadge';
import { HintSpoiler } from '../CacheDetails/HintSpoiler';
import { Icon } from '../Icon';
import { buttonClasses } from '../ui/classes';
import { useFocusOnMount } from '../ui/focus';
import { OutcomeButtons } from './OutcomeButtons';
import type { Guide } from './useWalkGuide';
import { Whereabouts } from './Whereabouts';

interface TargetCardProps {
  target: Geocache;
  guide: Guide;
  location: GeolocationState;
  /** Milliseconds. */
  now: number;
  canUndo: boolean;
  compassNeedsPermission: boolean;
  onEnableCompass: () => void;
  onRecord: (code: string, outcome: WalkOutcome) => void;
  onUndo: () => void;
}

/** The next cache: where it is, how to log it, how to get there by other means. */
export function TargetCard({
  target,
  guide,
  location,
  now,
  canUndo,
  compassNeedsPermission,
  onEnableCompass,
  onRecord,
  onUndo,
}: TargetCardProps) {
  const { t } = useI18n();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useFocusOnMount(headingRef);
  const announcementRef = useRef<HTMLDivElement>(null);
  // Scrolled down to the hint, the walker sees the next cache come up.
  useEffect(() => {
    announcementRef.current?.scrollIntoView({ block: 'nearest' });
  }, [target.code]);
  return (
    <section
      data-testid="walk-target"
      aria-labelledby="walk-target-name"
      className="space-y-4"
    >
      <div className="space-y-1">
        {/* Kept from cache to cache, so screen readers hear the next one while the focus stays on the button pressed. */}
        <div ref={announcementRef} aria-live="polite" aria-atomic="true">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t('walk.next')} ·{' '}
            <span data-testid="walk-target-code">{target.code}</span>
          </p>
          <h2
            ref={headingRef}
            id="walk-target-name"
            tabIndex={-1}
            className="mt-1 text-lg font-bold leading-tight outline-none"
          >
            {target.name}
          </h2>
        </div>
        <HealthBadge cache={target} />
      </div>
      <Whereabouts guide={guide} location={location} now={now} />
      {compassNeedsPermission && (
        <button
          type="button"
          onClick={onEnableCompass}
          className={buttonClasses('soft', 'w-full')}
        >
          <Icon name="compass" />
          {t('walk.compass.enable')}
        </button>
      )}
      <OutcomeButtons
        canUndo={canUndo}
        onRecord={(outcome) => onRecord(target.code, outcome)}
        onUndo={onUndo}
      />
      <CacheFacts cache={target} />
      <HintSpoiler key={target.code} hint={target.hint} />
      <CacheLinks cache={target} />
    </section>
  );
}
