'use client';

import { useCallback, useEffect, useState } from 'react';

const SETTLE_MS = 600;

/** True for a moment after mounting and after each `settle`: a tap then is the second half of a double tap, meant for what was there before. */
export function useSettling(): { settling: boolean; settle: () => void } {
  const [settling, setSettling] = useState(true);
  useEffect(() => {
    if (!settling) return;
    const timer = window.setTimeout(() => setSettling(false), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [settling]);
  const settle = useCallback(() => setSettling(true), []);
  return { settling, settle };
}
