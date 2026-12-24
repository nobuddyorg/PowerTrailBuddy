import type { Geocache } from '../geocache/types';
import { distanceMeters } from '../trails/geo';
import { pairKey } from '../trails/walkingDistances';

/** FOSSGIS's public OSRM server, foot profile; its policy allows one request per second and no heavy use. */
export const ROUTER_ORIGIN = 'https://routing.openstreetmap.de';

/** The table request for every walking distance among the caches, in meters. */
export function tableUrl(caches: readonly Geocache[]): string {
  const coordinates = caches
    .map(
      (cache) => `${cache.longitude.toFixed(6)},${cache.latitude.toFixed(6)}`,
    )
    .join(';');
  // The server ignores the profile segment; routed-foot picks the foot graph.
  return `${ROUTER_ORIGIN}/routed-foot/table/v1/foot/${coordinates}?annotations=distance&generate_hints=false`;
}

interface Table {
  /** Walking meters between the caches' nearest points on the path network; null where no path joins them. */
  distances: (number | null)[][];
  /** With the straight meters from each cache to its nearest point on the path network. */
  sources: { distance: number }[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isMeters = (value: unknown): value is number =>
  Number.isFinite(value) && (value as number) >= 0;

function isDistanceRow(
  value: unknown,
  size: number,
): value is (number | null)[] {
  return (
    Array.isArray(value) &&
    value.length === size &&
    value.every((cell) => cell === null || isMeters(cell))
  );
}

function areSources(
  value: unknown,
  size: number,
): value is { distance: number }[] {
  return (
    Array.isArray(value) &&
    value.length === size &&
    value.every((source) => isRecord(source) && isMeters(source.distance))
  );
}

function tableOf(body: unknown, size: number): Table {
  if (!isRecord(body) || body.code !== 'Ok')
    throw new Error(
      `Routing failed: ${isRecord(body) ? String(body.code) : 'no answer'}`,
    );
  const { distances, sources } = body;
  if (
    !Array.isArray(distances) ||
    distances.length !== size ||
    !distances.every((row) => isDistanceRow(row, size)) ||
    !areSources(sources, size)
  )
    throw new Error('Routing answer without a distance table');
  return { distances, sources };
}

/** Every pair's walking meters from a table answer, the way from each cache to the path included; Infinity where no path joins them, either way round. */
export function parseTable(
  caches: readonly Geocache[],
  body: unknown,
): [string, number][] {
  const { distances, sources } = tableOf(body, caches.length);
  const entries: [string, number][] = [];
  caches.forEach((from, row) => {
    caches.slice(row + 1).forEach((to, offset) => {
      const column = row + 1 + offset;
      const there = distances[row][column];
      const back = distances[column][row];
      // No more than the straight line: two caches far off any mapped path are walked between directly.
      const offPath = Math.min(
        sources[row].distance + sources[column].distance,
        distanceMeters(from, to),
      );
      entries.push([
        pairKey(from, to),
        there === null || back === null
          ? Infinity
          : Math.max(there, back) + offPath,
      ]);
    });
  });
  return entries;
}
