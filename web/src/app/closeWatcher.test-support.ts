import { act } from '@testing-library/react';
import { vi } from 'vitest';

/** Installs a stand-in for the browser's close watchers; undo it with `vi.unstubAllGlobals()`. */
export function stubCloseWatchers() {
  const active: FakeCloseWatcher[] = [];

  class FakeCloseWatcher {
    onclose: (() => void) | null = null;

    constructor() {
      active.push(this);
    }

    destroy() {
      if (active.includes(this)) active.splice(active.indexOf(this), 1);
    }
  }

  vi.stubGlobal('CloseWatcher', FakeCloseWatcher);
  return {
    active,
    /** Android's Back: the newest watcher is spent and closes its layer; false when the page has none, and Back would leave it. */
    pressBack: (): boolean => {
      const newest = active.pop();
      act(() => newest?.onclose?.());
      return newest !== undefined;
    },
  };
}
