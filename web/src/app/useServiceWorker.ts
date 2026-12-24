'use client';

import { useEffect } from 'react';

import { withBasePath } from './env';

export function useServiceWorker(): void {
  useEffect(() => {
    // `next dev` serves unhashed, changing chunks that a cache-first worker would pin.
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;
    // Read as a literal `process.env.NEXT_PUBLIC_X` expression, the only form Next's static export inlines.
    const build = process.env.NEXT_PUBLIC_BUILD_ID ?? '';
    // A new script URL per build installs a new worker, which deletes the caches of builds older than the one it replaces.
    navigator.serviceWorker
      .register(withBasePath(`/sw.js?build=${build}`), {
        scope: withBasePath('/'),
      })
      .catch((error: unknown) => {
        console.error('Service worker registration failed:', error);
      });
  }, []);
}
