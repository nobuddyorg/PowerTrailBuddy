import type { Map as LeafletMap } from 'leaflet';

import type { MapProps } from './types';
import { watchUserMoves } from './userMoves';

type Labels = Pick<MapProps['labels'], 'attribution' | 'zoomIn' | 'zoomOut'>;

/** Puts the credit and the zoom buttons on the map, in the app's language, and calls `onMove` for every pan or zoom by hand; returns the way to take them off. */
export function addControls(
  { L, map }: { L: typeof import('leaflet'); map: LeafletMap },
  { labels, onMove }: { labels: Labels; onMove: () => void },
): () => void {
  // On the left, clear of the buttons: raised above the sheet, it would cover the lowest one on a small phone.
  const credit = L.control
    .attribution({ position: 'bottomleft' })
    .addAttribution(
      `&copy; <a href="https://www.openstreetmap.org/copyright">${labels.attribution}</a>`,
    )
    .addTo(map);
  const zoom = L.control
    .zoom({
      position: 'topright',
      zoomInTitle: labels.zoomIn,
      zoomOutTitle: labels.zoomOut,
    })
    .addTo(map);
  const stopWatching = watchUserMoves(map, zoom, onMove);
  return () => {
    stopWatching();
    credit.remove();
    zoom.remove();
  };
}
