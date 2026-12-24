'use client';

import { useRef } from 'react';

import { useI18n } from '../../i18n/useI18n';
import type { GeolocationState } from '../../useGeolocation';
import type { Translate } from '../labels';
import { buttonClasses } from '../ui/classes';

export type LocationStatus = GeolocationState['status'];

function statusText(t: Translate, status: LocationStatus): string {
  switch (status) {
    case 'waiting':
      return t('location.waiting');
    case 'denied':
      return t('location.denied');
    case 'unavailable':
      return t('location.unavailable');
    case 'idle':
    case 'located':
      return '';
  }
}

/** Why "nearest" or "near me" has no effect yet, and the way to turn the position on. */
export function PositionNotice({
  status,
  onNeedPosition,
}: {
  /** 'located' shows nothing. */
  status: LocationStatus;
  onNeedPosition: () => void;
}) {
  const { t } = useI18n();
  const textRef = useRef<HTMLParagraphElement>(null);
  const text = statusText(t, status);
  return (
    <>
      {status === 'idle' && (
        <button
          type="button"
          data-testid="trail-use-position"
          onClick={() => {
            // The button goes once asked, and focus would go with it.
            textRef.current!.focus();
            onNeedPosition();
          }}
          className={buttonClasses('secondary', 'mt-2')}
        >
          {t('trails.usePosition')}
        </button>
      )}
      {/* Always mounted, so screen readers announce what appears in it. */}
      <p
        ref={textRef}
        role="status"
        tabIndex={-1}
        data-testid="trail-location"
        className="text-sm text-muted-foreground outline-none"
      >
        {text && <span className="block pt-2">{text}</span>}
      </p>
    </>
  );
}
