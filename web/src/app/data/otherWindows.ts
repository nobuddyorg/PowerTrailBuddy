export interface OtherWindows {
  tell: () => void;
  close: () => void;
}

/** No line to any window: nothing is told, nobody hears. */
export const NO_OTHER_WINDOWS: OtherWindows = {
  tell: () => {},
  close: () => {},
};

/** A line to the app's other open windows, on this device only: `tell` runs their `onTold`, never this window's own. */
export function connectOtherWindows(onTold: () => void): OtherWindows {
  // Missing before Safari 15.4: a window then hears of a change once it is looked at again.
  if (!('BroadcastChannel' in globalThis)) return NO_OTHER_WINDOWS;
  // Named after the app: other sites on the same host share the origin.
  const channel = new BroadcastChannel('powertrailbuddy');
  channel.onmessage = onTold;
  return {
    tell: () => channel.postMessage(null),
    close: () => channel.close(),
  };
}
