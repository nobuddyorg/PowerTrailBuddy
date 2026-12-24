import type { LatLngTuple, Map as LeafletMap } from 'leaflet';

import type { Coordinates } from '../../lib/geocache/types';
import { coveredPixels } from './coveredPixels';

const FIT_MAX_ZOOM = 17;
const FOLLOW_MIN_ZOOM = 16;
const EDGE = 32;
const FOLLOW_EDGE = 64;

interface View {
  points: readonly Coordinates[];
  /** The share of the viewport's height an overlay covers at the map's bottom. */
  coveredBottom: number;
}

export const toLatLng = ({ latitude, longitude }: Coordinates): LatLngTuple => [
  latitude,
  longitude,
];

const coveredOf = (
  map: LeafletMap,
  { coveredBottom, edge }: { coveredBottom: number; edge: number },
) =>
  coveredPixels({
    viewportHeight: window.innerHeight,
    coveredBottom,
    mapHeight: map.getSize().y,
    edge,
  });

/** Fits the points once into the part of the map left uncovered. */
export function showView(map: LeafletMap, { points, coveredBottom }: View) {
  const covered = coveredOf(map, { coveredBottom, edge: EDGE });
  map.fitBounds(points.map(toLatLng), {
    paddingTopLeft: [EDGE, EDGE],
    paddingBottomRight: [EDGE, EDGE + covered],
    maxZoom: FIT_MAX_ZOOM,
  });
}

/** Keeps the points in the uncovered part: one point centred there, several fitted with room to move. */
export function followView(map: LeafletMap, { points, coveredBottom }: View) {
  const covered = coveredOf(map, { coveredBottom, edge: FOLLOW_EDGE });
  if (points.length > 1) {
    map.fitBounds(points.map(toLatLng), {
      paddingTopLeft: [FOLLOW_EDGE, FOLLOW_EDGE],
      paddingBottomRight: [FOLLOW_EDGE, FOLLOW_EDGE + covered],
      maxZoom: FIT_MAX_ZOOM + 1,
    });
    return;
  }
  const zoom = Math.max(map.getZoom(), FOLLOW_MIN_ZOOM);
  const point = map.project(toLatLng(points[0]), zoom).add([0, covered / 2]);
  map.setView(map.unproject(point, zoom), zoom);
}
