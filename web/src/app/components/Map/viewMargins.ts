// Leaflet's fit goes to an absurd zoom, far out or all the way in, when hardly any room is left for it.
const MIN_CLEAR_PIXELS = 64;

// Both edges together take at most half of a short map's clear part.
const MAX_EDGE_SHARE = 1 / 4;

/** What a view keeps free of its points, in pixels: the map's part under the overlay, and an edge around the clear part, both less on a short map. */
export function viewMargins({
  viewportHeight,
  coveredBottom,
  mapHeight,
  edge,
}: {
  viewportHeight: number;
  /** The share of the viewport's height the overlay covers. */
  coveredBottom: number;
  mapHeight: number;
  /** The edge on a map with room for it. */
  edge: number;
}): { covered: number; edge: number } {
  const covered = Math.max(
    0,
    Math.min(viewportHeight * coveredBottom, mapHeight - MIN_CLEAR_PIXELS),
  );
  return {
    covered,
    edge: Math.min(edge, (mapHeight - covered) * MAX_EDGE_SHARE),
  };
}
