import type { Map as LeafletMap } from 'leaflet';

import type { Coordinates } from '../../lib/geocache/types';
import { directionArrows } from './directionArrows';
import { arrowElement } from './elements';
import { toLatLng } from './views';

const ARROW_SIZE = 16;

/** Draws arrows along the way, again after every move of the map, as they depend on how long a leg is on the screen; returns the way to stop. */
export function drawWayArrows(
  { L, map }: { L: typeof import('leaflet'); map: LeafletMap },
  way: readonly Coordinates[],
): () => void {
  const layer = L.layerGroup().addTo(map);
  const draw = () => {
    layer.clearLayers();
    const onScreen = way.map((point) =>
      map.latLngToContainerPoint(toLatLng(point)),
    );
    for (const { x, y, degrees } of directionArrows(onScreen, map.getSize())) {
      L.marker(map.containerPointToLatLng([x, y]), {
        icon: L.divIcon({
          html: arrowElement(degrees),
          className: '',
          iconSize: [ARROW_SIZE, ARROW_SIZE],
        }),
        interactive: false,
        keyboard: false,
        // Under the ticks and the user's own dot.
        zIndexOffset: -1000,
      }).addTo(layer);
    }
  };
  draw();
  map.on('moveend', draw);
  return () => {
    map.off('moveend', draw);
    layer.remove();
  };
}
