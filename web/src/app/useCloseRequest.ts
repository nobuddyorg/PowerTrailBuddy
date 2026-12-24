'use client';

import { useEffect, useEffectEvent } from 'react';

/** The part of the platform's close watcher used here; TypeScript's DOM types do not know it yet. */
interface CloseWatcher {
  onclose: (() => void) | null;
  destroy(): void;
}

interface CloseWatcherWindow {
  CloseWatcher?: new () => CloseWatcher;
}

interface CloseRequest {
  /** Names the layer on screen, so the next one gets a request of its own; '' while there is nothing to close. */
  key: string;
  onClose: () => void;
}

/** Closes the layer on Android's Back or a desktop's Escape; without close watchers Back leaves the app, as on any page. */
export function useCloseRequest({ key, onClose }: CloseRequest): void {
  const close = useEffectEvent(onClose);
  useEffect(() => {
    const { CloseWatcher } = window as CloseWatcherWindow;
    if (key === '' || !CloseWatcher) return;
    // Spent after one request, hence one per layer.
    const watcher = new CloseWatcher();
    watcher.onclose = () => close();
    return () => watcher.destroy();
  }, [key]);
}
