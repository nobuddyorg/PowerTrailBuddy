import type { Map as LeafletMap } from 'leaflet';

import type { Coordinates } from '../../lib/geocache/types';
import { areInSight, centreInSight, centreOn, revealPoint } from './views';

/** What the app last showed on the map. */
export interface Shown {
  points: readonly Coordinates[];
  again: () => void;
  /** Whether the user has panned or zoomed by hand since. */
  movedOn: boolean;
}

interface Watched {
  /** The share of the viewport's height an overlay covers at the map's bottom, as it is now. */
  coveredBottom: () => number;
  lastShown: () => Shown | undefined;
}

/** Keeps the map measured as its container changes, and what was in sight in sight as a phone is turned. */
export function watchSize(
  map: LeafletMap,
  { coveredBottom, lastShown }: Watched,
): {
  /** To be called when the overlay covers more or less of the map. */
  coverChanged: () => void;
  stop: () => void;
} {
  const container = map.getContainer();
  const coverNow = () => ({
    viewportHeight: window.innerHeight,
    coveredBottom: coveredBottom(),
  });
  let width = container.clientWidth;
  let cover = coverNow();

  const showAfterTurn = (keepInSight: () => void) => {
    const shown = lastShown();
    if (shown && !shown.movedOn) shown.again();
    else keepInSight();
  };

  // Leaflet caches the container size, so a resize leaves grey tiles until it re-measures.
  const observer = new ResizeObserver(() => {
    const centre = centreInSight(map, cover);
    const points = lastShown()?.points ?? [];
    const seen = areInSight(map, points, cover) ? points : [];
    map.invalidateSize();
    // The height alone changes with the keyboard and the address bar too.
    const turned = container.clientWidth !== width;
    width = container.clientWidth;
    cover = coverNow();
    if (!turned) return;
    showAfterTurn(() => {
      // Half-way through an animation, the next resize would take a passing place for what was in sight.
      const still = { coveredBottom: coveredBottom(), animate: false };
      centreOn(map, centre, { zoom: map.getZoom(), ...still });
      // The first one last, so it is in sight where there is no room for all.
      for (const point of [...seen].reverse())
        revealPoint(map, { points: [point], ...still });
    });
  });
  observer.observe(container);
  return {
    coverChanged: () => {
      // With another width, the observer is about to run and needs the cover from before.
      if (container.clientWidth === width) cover = coverNow();
    },
    stop: () => observer.disconnect(),
  };
}
