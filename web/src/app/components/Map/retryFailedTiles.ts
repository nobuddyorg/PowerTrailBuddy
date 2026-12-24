import type { TileErrorEvent, TileEvent, TileLayer } from 'leaflet';

/** Asks again for the tiles on the map that failed, whenever the network or the page is back; returns the way to stop. */
export function retryFailedTiles(tiles: TileLayer): () => void {
  const failed = new Set<HTMLImageElement>();
  const onError = ({ tile }: TileErrorEvent) => failed.add(tile);
  const onUnload = ({ tile }: TileEvent) => failed.delete(tile);
  const retry = () => {
    if (document.hidden || !navigator.onLine) return;
    const again = [...failed];
    failed.clear();
    // Leaflet's own load and error handlers are still on the image, and setting its address anew loads it anew.
    for (const tile of again) tile.setAttribute('src', tile.src);
  };
  const listening = new AbortController();
  const { signal } = listening;
  tiles.on('tileerror', onError);
  tiles.on('tileunload', onUnload);
  window.addEventListener('online', retry, { signal });
  document.addEventListener('visibilitychange', retry, { signal });
  return () => {
    listening.abort();
    tiles.off('tileerror', onError);
    tiles.off('tileunload', onUnload);
  };
}
