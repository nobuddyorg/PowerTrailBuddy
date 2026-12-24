import { afterEach, describe, expect, it, vi } from 'vitest';

import { connectOtherWindows, type OtherWindows } from './otherWindows';

const open: OtherWindows[] = [];

function openWindow() {
  const onTold = vi.fn();
  const others = connectOtherWindows(onTold);
  open.push(others);
  return { ...others, onTold };
}

afterEach(() => {
  open.splice(0).forEach((others) => others.close());
  vi.unstubAllGlobals();
});

describe('connectOtherWindows', () => {
  it('reaches every other window, and not the one that tells', async () => {
    const [first, second, third] = [openWindow(), openWindow(), openWindow()];
    first.tell();
    await vi.waitFor(() => {
      expect(second.onTold).toHaveBeenCalledOnce();
      expect(third.onTold).toHaveBeenCalledOnce();
    });
    expect(first.onTold).not.toHaveBeenCalled();
  });

  it('reaches no window that was closed', async () => {
    const [first, closed, last] = [openWindow(), openWindow(), openWindow()];
    closed.close();
    first.tell();
    await vi.waitFor(() => expect(last.onTold).toHaveBeenCalledOnce());
    expect(closed.onTold).not.toHaveBeenCalled();
  });

  it("talks under the app's own name, as other sites can share its origin", async () => {
    const listener = new BroadcastChannel('powertrailbuddy');
    const heard = vi.fn();
    listener.onmessage = heard;
    openWindow().tell();
    await vi.waitFor(() => expect(heard).toHaveBeenCalledOnce());
    listener.close();
  });

  it('does nothing in a browser without broadcast channels', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    Reflect.deleteProperty(globalThis, 'BroadcastChannel');
    const { tell, close, onTold } = openWindow();
    tell();
    close();
    expect(onTold).not.toHaveBeenCalled();
  });
});
