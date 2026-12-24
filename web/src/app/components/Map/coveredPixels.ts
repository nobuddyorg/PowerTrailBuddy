// Leaflet zooms all the way in on a fit that has no room left at all.
const MIN_CLEAR_PIXELS = 64;

/** How much of the map's bottom a view keeps clear of the overlay, never so much that a short map has no room left. */
export function coveredPixels({
  viewportHeight,
  coveredBottom,
  mapHeight,
  edge,
}: {
  viewportHeight: number;
  /** The share of the viewport's height the overlay covers. */
  coveredBottom: number;
  mapHeight: number;
  /** The space the view leaves at the top, and at the bottom above the overlay. */
  edge: number;
}): number {
  const spare = mapHeight - 2 * edge - MIN_CLEAR_PIXELS;
  return Math.max(0, Math.min(viewportHeight * coveredBottom, spare));
}
