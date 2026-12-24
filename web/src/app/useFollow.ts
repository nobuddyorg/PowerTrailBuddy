'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { useToast } from './components/Toast/ToastProvider';
import { useI18n } from './i18n/useI18n';
import type { GeolocationState } from './useGeolocation';

/** The locate button: starts the position, follows it on the map until the user pans, explains a refusal. */
export function useFollow({
  location,
  start,
  initiallyFollowing,
}: {
  location: GeolocationState;
  start: () => void;
  initiallyFollowing: boolean;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const [following, setFollowing] = useState(initiallyFollowing);

  const asked = useRef(false);

  const locate = useCallback(() => {
    asked.current = true;
    start();
    setFollowing(true);
  }, [start]);

  // On the location itself, not its status: asking again after a refusal can end in the same status.
  useEffect(() => {
    if (!asked.current) return;
    if (location.status === 'idle' || location.status === 'waiting') return;
    asked.current = false;
    if (location.status === 'denied') toast.show(t('location.denied'));
    if (location.status === 'unavailable')
      toast.show(t('location.unavailable'));
  }, [location, t, toast]);

  return {
    following,
    locate,
    stopFollowing: useCallback(() => setFollowing(false), []),
  };
}
