// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { stubCloseWatchers } from './closeWatcher.test-support';
import { useCloseRequest } from './useCloseRequest';

function renderLayer(key: string) {
  const first = vi.fn();
  return {
    first,
    ...renderHook((props) => useCloseRequest(props), {
      initialProps: { key, onClose: first },
    }),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useCloseRequest', () => {
  it('closes the layer on a close request, the way it was last told to', () => {
    const { active, pressBack } = stubCloseWatchers();
    const { first, rerender } = renderLayer('trail:a');
    const [watcher] = active;
    const latest = vi.fn();
    rerender({ key: 'trail:a', onClose: latest });
    expect(active).toEqual([watcher]);

    expect(pressBack()).toBe(true);
    expect(latest).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });

  it('listens again for the layer below once the one above is closed', () => {
    const { active, pressBack } = stubCloseWatchers();
    const { first, rerender } = renderLayer('cache:GC1');
    pressBack();
    rerender({ key: 'trail:a', onClose: first });
    expect(active).toHaveLength(1);
    pressBack();
    expect(first).toHaveBeenCalledTimes(2);
  });

  it('leaves the request to the browser with nothing to close', () => {
    const { pressBack } = stubCloseWatchers();
    const { first, rerender } = renderLayer('');
    expect(pressBack()).toBe(false);
    rerender({ key: 'trail:a', onClose: first });
    rerender({ key: '', onClose: first });
    expect(pressBack()).toBe(false);
    expect(first).not.toHaveBeenCalled();
  });

  it('stops listening once the layer is gone', () => {
    const { active } = stubCloseWatchers();
    renderLayer('dialog').unmount();
    expect(active).toEqual([]);
  });

  it('does nothing in a browser without close watchers', () => {
    expect(() => renderLayer('trail:a').unmount()).not.toThrow();
  });
});
