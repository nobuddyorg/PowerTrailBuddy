import type {
  FitBoundsOptions,
  LatLng,
  LatLngExpression,
  LatLngTuple,
  Map as LeafletMap,
} from 'leaflet';

import type { Coordinates } from '../../lib/geocache/types';
import { viewMargins } from './viewMargins';

const FIT_MAX_ZOOM = 17;
const FOLLOW_MIN_ZOOM = 16;
const EDGE = 32;
const FOLLOW_EDGE = 64;

interface View {
  points: readonly Coordinates[];
  /** The share of the viewport's height an overlay covers at the map's bottom. */
  coveredBottom: number;
  /** Leaflet decides when left out. */
  animate?: boolean;
}

/** What left the uncovered part its height when Leaflet last measured the map. */
export interface Cover {
  viewportHeight: number;
  coveredBottom: number;
}

export const toLatLng = ({ latitude, longitude }: Coordinates): LatLngTuple => [
  latitude,
  longitude,
];

const marginsOf = (
  map: LeafletMap,
  { coveredBottom, edge }: { coveredBottom: number; edge: number },
) =>
  viewMargins({
    viewportHeight: window.innerHeight,
    coveredBottom,
    mapHeight: map.getSize().y,
    edge,
  });

function paddingOf(
  map: LeafletMap,
  wanted: { coveredBottom: number; edge: number },
): Pick<FitBoundsOptions, 'paddingTopLeft' | 'paddingBottomRight'> {
  const { covered, edge } = marginsOf(map, wanted);
  return {
    paddingTopLeft: [edge, edge],
    paddingBottomRight: [edge, edge + covered],
  };
}

/** Fits the points once into the part of the map left uncovered. */
export function showView(
  map: LeafletMap,
  { points, coveredBottom, animate }: View,
) {
  map.fitBounds(points.map(toLatLng), {
    ...paddingOf(map, { coveredBottom, edge: EDGE }),
    maxZoom: FIT_MAX_ZOOM,
    animate,
  });
}

/** Moves the map, at the zoom it has, only as far as brings the first point into the uncovered part. */
export function revealPoint(
  map: LeafletMap,
  { points, coveredBottom, animate }: View,
) {
  map.panInside(toLatLng(points[0]), {
    ...paddingOf(map, { coveredBottom, edge: EDGE }),
    animate,
  });
}

/** Keeps the points in the uncovered part: one point centred there, several fitted with room to move. */
export function followView(
  map: LeafletMap,
  { points, coveredBottom, animate }: View,
) {
  if (points.length > 1) {
    map.fitBounds(points.map(toLatLng), {
      ...paddingOf(map, { coveredBottom, edge: FOLLOW_EDGE }),
      maxZoom: FIT_MAX_ZOOM + 1,
      animate,
    });
    return;
  }
  const zoom = Math.max(map.getZoom(), FOLLOW_MIN_ZOOM);
  centreOn(map, toLatLng(points[0]), { zoom, coveredBottom, animate });
}

/** Puts a point in the middle of the uncovered part. */
export function centreOn(
  map: LeafletMap,
  point: LatLngExpression,
  {
    zoom,
    coveredBottom,
    animate,
  }: { zoom: number; coveredBottom: number; animate?: boolean },
) {
  const { covered } = marginsOf(map, { coveredBottom, edge: 0 });
  const centre = map.project(point, zoom).add([0, covered / 2]);
  map.setView(map.unproject(centre, zoom), zoom, { animate });
}

function sizeInSight(
  map: LeafletMap,
  cover: Cover,
): { width: number; height: number } {
  const { x, y } = map.getSize();
  const { covered } = viewMargins({ ...cover, mapHeight: y, edge: 0 });
  return { width: x, height: y - covered };
}

/** What is in the middle of the uncovered part. */
export function centreInSight(map: LeafletMap, cover: Cover): LatLng {
  const { width, height } = sizeInSight(map, cover);
  return map.containerPointToLatLng([width / 2, height / 2]);
}

/** Whether every point is on the uncovered part. */
export function areInSight(
  map: LeafletMap,
  points: readonly Coordinates[],
  cover: Cover,
): boolean {
  const { width, height } = sizeInSight(map, cover);
  return points.every((point) => {
    const { x, y } = map.latLngToContainerPoint(toLatLng(point));
    return x >= 0 && x <= width && y >= 0 && y <= height;
  });
}
