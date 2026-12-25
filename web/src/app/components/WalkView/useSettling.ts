'use client';

import { useCallback, useEffect, useState } from 'react';

const SETTLE_MS = 600;

/** True for a moment after mounting and after each `settle`: a tap then is the second half of a double tap, meant for what was there before. */
export function useSettling(): { settling: boolean; settle: () => void } {
  // Counted, so that settling again starts the moment anew.
  const [taps, setTaps] = useState(1);
  useEffect(() => {
    if (taps === 0) return;
    const timer = window.setTimeout(() => setTaps(0), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [taps]);
  const settle = useCallback(() => setTaps((count) => count + 1), []);
  return { settling: taps > 0, settle };
}
