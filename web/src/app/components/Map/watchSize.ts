import type { Map as LeafletMap } from 'leaflet';

import { centreInSight, centreOn } from './views';

interface Watched {
  /** The share of the viewport's height an overlay covers at the map's bottom, as it is now. */
  coveredBottom: () => number;
  /** Shows again what the app last showed; false once the user has moved the map on. */
  showAgain: () => boolean;
}

/** Keeps the map measured as its container changes, and what was in sight in sight as a phone is turned; returns the way to stop. */
export function watchSize(
  map: LeafletMap,
  { coveredBottom, showAgain }: Watched,
): () => void {
  const container = map.getContainer();
  let width = container.clientWidth;
  let viewportHeight = window.innerHeight;
  let covered = coveredBottom();
  // Leaflet caches the container size, so a resize leaves grey tiles until it re-measures.
  const observer = new ResizeObserver(() => {
    const centre = centreInSight(map, {
      viewportHeight,
      coveredBottom: covered,
    });
    map.invalidateSize();
    // The height alone changes with the keyboard and the address bar too.
    const turned = container.clientWidth !== width;
    width = container.clientWidth;
    viewportHeight = window.innerHeight;
    covered = coveredBottom();
    if (turned && !showAgain())
      centreOn(map, centre, {
        zoom: map.getZoom(),
        coveredBottom: covered,
        // Half-way through, the next resize would take a passing place for what was in sight.
        animate: false,
      });
  });
  observer.observe(container);
  return () => observer.disconnect();
}
