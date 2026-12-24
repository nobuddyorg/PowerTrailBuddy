// @vitest-environment jsdom
import type { TileLayer } from 'leaflet';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { retryFailedTiles } from './retryFailedTiles';

type TileHandler = (event: { tile: HTMLImageElement }) => void;

// A stand-in for the tile layer's events, and tiles that count how often their address is set.
function fakeTiles() {
  const handlers = new Map<string, TileHandler>();
  const layer = {
    on: (event: string, handler: TileHandler) => handlers.set(event, handler),
    off: (event: string, handler: TileHandler) => {
      if (handlers.get(event) === handler) handlers.delete(event);
    },
  };
  return {
    layer: layer as unknown as TileLayer,
    handlers,
    fail: (tile: HTMLImageElement) => handlers.get('tileerror')?.({ tile }),
    unload: (tile: HTMLImageElement) => handlers.get('tileunload')?.({ tile }),
  };
}

function makeTile(name: string) {
  const tile = document.createElement('img');
  tile.src = `https://tiles.example/${name}.png`;
  return { tile, requests: vi.spyOn(tile, 'setAttribute') };
}

const goOnline = () => window.dispatchEvent(new Event('online'));
const switchTab = () => document.dispatchEvent(new Event('visibilitychange'));

let tiles: ReturnType<typeof fakeTiles>;
let stop: () => void;

beforeEach(() => {
  tiles = fakeTiles();
  stop = retryFailedTiles(tiles.layer);
});

afterEach(() => {
  stop();
  vi.restoreAllMocks();
});

describe('retryFailedTiles', () => {
  it('asks again for each failed tile once the network is back, and only once', () => {
    const first = makeTile('first');
    const second = makeTile('second');
    tiles.fail(first.tile);
    tiles.fail(second.tile);
    goOnline();
    expect(first.requests.mock.calls).toEqual([
      ['src', 'https://tiles.example/first.png'],
    ]);
    expect(second.requests).toHaveBeenCalledTimes(1);
    goOnline();
    expect(first.requests).toHaveBeenCalledTimes(1);
  });

  it('asks again when the page is back in view', () => {
    const { tile, requests } = makeTile('first');
    tiles.fail(tile);
    switchTab();
    expect(requests).toHaveBeenCalledTimes(1);
  });

  it('keeps a tile that fails again for the next time', () => {
    const { tile, requests } = makeTile('first');
    requests.mockImplementationOnce(() => tiles.fail(tile));
    tiles.fail(tile);
    goOnline();
    expect(requests).toHaveBeenCalledTimes(1);
    goOnline();
    expect(requests).toHaveBeenCalledTimes(2);
  });

  it('waits while the page is hidden or offline', () => {
    const { tile, requests } = makeTile('first');
    tiles.fail(tile);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    goOnline();
    hidden.mockReturnValue(false);
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    switchTab();
    expect(requests).not.toHaveBeenCalled();
    onLine.mockReturnValue(true);
    switchTab();
    expect(requests).toHaveBeenCalledTimes(1);
  });

  it('forgets a tile that has left the map', () => {
    const { tile, requests } = makeTile('first');
    tiles.fail(tile);
    tiles.unload(tile);
    goOnline();
    expect(requests).not.toHaveBeenCalled();
  });

  it('stops listening when asked', () => {
    const { tile, requests } = makeTile('first');
    tiles.fail(tile);
    stop();
    goOnline();
    switchTab();
    expect(requests).not.toHaveBeenCalled();
    expect(tiles.handlers.size).toBe(0);
  });
});
