import type { MapMarker } from './types';

/** The marker closest to a tap, the later (upper) one on a tie; `markers` holds at least the one that was hit. */
export function nearestMarker(
  markers: readonly MapMarker[],
  distanceTo: (marker: MapMarker) => number,
): MapMarker {
  return markers.reduce((nearest, marker) =>
    distanceTo(marker) <= distanceTo(nearest) ? marker : nearest,
  );
}
