'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

function subscribeOnline(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

/** False while the browser reports no network; the prerender assumes online. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}

/** Whether a media query matches now; the prerender assumes it does not. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

const subscribeNever = () => () => {};

// iPadOS reports itself as a Mac; a Mac opens Apple's Maps links too, so the two need no telling apart.
const APPLE_DEVICE = /iPhone|iPad|iPod|Macintosh/;

/** Whether this is an Apple device, which opens maps.apple.com links but nothing for `geo:`; the prerender assumes not. */
export function useApplePlatform(): boolean {
  return useSyncExternalStore(
    subscribeNever,
    () => APPLE_DEVICE.test(navigator.userAgent),
    () => false,
  );
}

// WebKit's own property, not in the DOM typings; Safari on a Mac, which has no Home Screen, reports it too.
const isUninstalledHomeScreenApp = () =>
  (navigator as { standalone?: boolean }).standalone === false &&
  navigator.maxTouchPoints > 0;

/** Whether this is a browser tab on an iPhone or iPad, where only the Home Screen spares the app's data; the prerender assumes not. */
export function useHomeScreenHint(): boolean {
  return useSyncExternalStore(
    subscribeNever,
    isUninstalledHomeScreenApp,
    () => false,
  );
}

/** The current time in milliseconds, refreshed every `intervalMs` while active, and at once when active again. */
export function useNow(intervalMs: number, active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    // The clean-up runs as it turns active again: until the first tick the old time would stand.
    if (!active) return () => setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs, active]);
  return now;
}
