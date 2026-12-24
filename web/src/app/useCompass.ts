'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { compassHeading, headingChanged } from './lib/ui-logic/heading';

// Additions to the event (iOS Safari) and its constructor (Safari, Chromium).
interface CompassEvent extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
}
interface PermissionedOrientation {
  requestPermission?: (absolute?: boolean) => Promise<'granted' | 'denied'>;
}

// Re-rendering the arrow for every sensor tick costs more than a two-degree wobble is worth.
const SHOWN_CHANGE_DEGREES = 2;

function orientationApi(): PermissionedOrientation | undefined {
  return typeof DeviceOrientationEvent === 'undefined'
    ? undefined
    : (DeviceOrientationEvent as unknown as PermissionedOrientation);
}

// Reads the magnetometer too, so asking for it needs its permission.
const hasAbsoluteEvent = () => 'ondeviceorientationabsolute' in window;

/** The compass heading while active. Where the browser has a permission for it, that is asked for at once; if refused, or only granted in a tap (iOS), `requestPermission` asks again. */
export function useCompass(active: boolean): {
  heading?: number;
  needsPermission: boolean;
  requestPermission: () => void;
} {
  const [heading, setHeading] = useState<number>();
  const [needsPermission, setNeedsPermission] = useState(
    () => typeof orientationApi()?.requestPermission === 'function',
  );
  const shownRef = useRef<number>(undefined);

  useEffect(() => {
    if (!active || needsPermission || orientationApi() === undefined) return;
    const eventName = hasAbsoluteEvent()
      ? 'deviceorientationabsolute'
      : 'deviceorientation';
    const onOrientation = (event: Event) => {
      const { webkitCompassHeading, alpha, absolute } = event as CompassEvent;
      const next = compassHeading({
        webkitCompassHeading,
        alpha,
        absolute: absolute || eventName === 'deviceorientationabsolute',
        screenAngle: window.screen.orientation?.angle ?? 0,
      });
      if (
        next === undefined ||
        !headingChanged(shownRef.current, next, SHOWN_CHANGE_DEGREES)
      )
        return;
      shownRef.current = next;
      setHeading(next);
    };
    window.addEventListener(eventName, onOrientation);
    return () => window.removeEventListener(eventName, onOrientation);
  }, [active, needsPermission]);

  const requestPermission = useCallback(() => {
    orientationApi()
      ?.requestPermission?.(hasAbsoluteEvent())
      .then((answer) => {
        if (answer === 'granted') setNeedsPermission(false);
      })
      .catch(() => {});
  }, []);

  // Granted already, or by default as in Chromium, this needs no tap.
  useEffect(() => {
    if (active && needsPermission) requestPermission();
  }, [active, needsPermission, requestPermission]);

  return {
    heading: active ? heading : undefined,
    needsPermission,
    requestPermission,
  };
}
