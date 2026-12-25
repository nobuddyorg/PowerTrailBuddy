// @vitest-environment jsdom
import L from 'leaflet';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { Coordinates } from '../../lib/geocache/types';
import {
  areInSight,
  centreInSight,
  centreOn,
  followView,
  revealPoint,
  showView,
  toLatLng,
} from './views';

const VIEWPORT_HEIGHT = 800;
// Two points about 1.4 km apart, on a line from south to north.
const SOUTH = { latitude: 50.3, longitude: 8.9 };
const NORTH = { latitude: 50.313, longitude: 8.9 };

const maps: L.Map[] = [];

// jsdom lays nothing out, so the container says its size itself.
function mapOf({ width = 400, height = 700 } = {}) {
  const container = document.createElement('div');
  Object.defineProperties(container, {
    clientWidth: { value: width },
    clientHeight: { value: height },
  });
  const map = L.map(container, { zoomAnimation: false, fadeAnimation: false });
  maps.push(map.setView([51, 10], 5, { animate: false }));
  return map;
}

const heightOf = (map: L.Map, point: Coordinates) =>
  map.latLngToContainerPoint(toLatLng(point)).y;

beforeEach(() => {
  Object.defineProperty(window, 'innerHeight', {
    value: VIEWPORT_HEIGHT,
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  for (const map of maps.splice(0)) map.remove();
});

describe('centreInSight', () => {
  it('is the point centreOn put in the middle above what covers the bottom', () => {
    for (const coveredBottom of [0, 0.5]) {
      const map = mapOf();
      centreOn(map, toLatLng(SOUTH), { zoom: 15, coveredBottom });
      expect(map.getZoom()).toBe(15);
      expect(heightOf(map, SOUTH)).toBeCloseTo(
        (700 - VIEWPORT_HEIGHT * coveredBottom) / 2,
        -1,
      );
      const { lat, lng } = centreInSight(map, {
        viewportHeight: VIEWPORT_HEIGHT,
        coveredBottom,
      });
      expect(lat).toBeCloseTo(SOUTH.latitude, 3);
      expect(lng).toBeCloseTo(SOUTH.longitude, 3);
    }
  });
});

describe('areInSight', () => {
  const cover = { viewportHeight: VIEWPORT_HEIGHT, coveredBottom: 0.5 };

  it.each([
    [200, 150, true],
    [2, 2, true],
    [398, 298, true],
    [-3, 150, false],
    [403, 150, false],
    [200, -3, false],
    [200, 303, false],
  ])('tells whether a point at %i, %i is on the uncovered part', (x, y, is) => {
    const map = mapOf();
    map.setZoom(15, { animate: false });
    const at = (left: number, top: number) => {
      const { lat, lng } = map.containerPointToLatLng([left, top]);
      return { latitude: lat, longitude: lng };
    };
    expect(areInSight(map, [at(x, y)], cover)).toBe(is);
    expect(areInSight(map, [at(100, 100), at(x, y)], cover)).toBe(is);
  });
});

describe('showView', () => {
  it('fits every point above what covers the bottom, by the height of the viewport', () => {
    const map = mapOf();
    showView(map, { points: [SOUTH, NORTH], coveredBottom: 0.5 });
    expect(heightOf(map, NORTH)).toBeGreaterThanOrEqual(32);
    expect(heightOf(map, SOUTH)).toBeLessThanOrEqual(700 - 400 - 32);
    // As close as that leaves room for: one level more is too close.
    const spread = heightOf(map, SOUTH) - heightOf(map, NORTH);
    expect(spread * 2).toBeGreaterThan(700 - 400 - 64);
  });

  it('fits into the whole map when nothing covers it', () => {
    const covered = mapOf();
    const open = mapOf();
    showView(covered, { points: [SOUTH, NORTH], coveredBottom: 0.5 });
    showView(open, { points: [SOUTH, NORTH], coveredBottom: 0 });
    expect(open.getZoom()).toBeGreaterThan(covered.getZoom());
  });

  it('shows every point in the strip left on a phone held sideways', () => {
    window.innerHeight = 360;
    const map = mapOf({ width: 860, height: 250 });
    showView(map, { points: [SOUTH, NORTH], coveredBottom: 0.55 });
    expect(heightOf(map, NORTH)).toBeGreaterThanOrEqual(0);
    expect(heightOf(map, SOUTH)).toBeLessThanOrEqual(250 - 360 * 0.55);
    expect(map.getZoom()).toBeGreaterThanOrEqual(10);
  });

  it('goes no closer than a neighbourhood for a single point', () => {
    const map = mapOf();
    showView(map, { points: [SOUTH], coveredBottom: 0 });
    expect(map.getZoom()).toBe(17);
  });
});

describe('revealPoint', () => {
  const at = (map: L.Map, x: number, y: number) => {
    const { lat, lng } = map.containerPointToLatLng([x, y]);
    return { latitude: lat, longitude: lng };
  };

  it('leaves the map as it is for a point in sight', () => {
    const map = mapOf();
    map.setZoom(13, { animate: false });
    const center = map.getCenter();
    revealPoint(map, { points: [at(map, 50, 200)], coveredBottom: 0.5 });
    expect(map.getZoom()).toBe(13);
    expect(map.getCenter()).toEqual(center);
  });

  it('moves a point out from under what covers the bottom, at the same zoom', async () => {
    const map = mapOf();
    map.setZoom(13, { animate: false });
    const point = at(map, 200, 600);
    const moved = new Promise((resolve) => map.once('moveend', resolve));
    revealPoint(map, { points: [point], coveredBottom: 0.5 });
    await moved;
    expect(map.getZoom()).toBe(13);
    expect(heightOf(map, point)).toBeCloseTo(700 - 400 - 32, -1);
  });
});

describe('followView', () => {
  it('centres a single point above what covers the bottom', () => {
    const map = mapOf();
    followView(map, { points: [SOUTH], coveredBottom: 0.5 });
    expect(map.getZoom()).toBe(16);
    expect(heightOf(map, SOUTH)).toBeCloseTo((700 - 400) / 2, -1);
  });

  it('keeps a closer zoom set by hand', () => {
    const map = mapOf();
    map.setZoom(18, { animate: false });
    followView(map, { points: [SOUTH], coveredBottom: 0 });
    expect(map.getZoom()).toBe(18);
  });

  it('keeps two points in the uncovered part, with room to move', () => {
    const map = mapOf();
    followView(map, { points: [SOUTH, NORTH], coveredBottom: 0.5 });
    expect(heightOf(map, NORTH)).toBeGreaterThanOrEqual(64);
    expect(heightOf(map, SOUTH)).toBeLessThanOrEqual(700 - 400 - 64);
  });

  it('keeps a single point above the sheet on a phone held sideways', () => {
    window.innerHeight = 360;
    const map = mapOf({ width: 860, height: 250 });
    followView(map, { points: [SOUTH], coveredBottom: 0.55 });
    expect(heightOf(map, SOUTH)).toBeLessThanOrEqual(250 - 360 * 0.55);
  });

  it('stays close to two points near each other on a very short map', () => {
    const map = mapOf({ width: 860, height: 130 });
    const near = { ...SOUTH, latitude: SOUTH.latitude + 0.0004 };
    followView(map, { points: [SOUTH, near], coveredBottom: 0 });
    expect(map.getZoom()).toBeGreaterThanOrEqual(16);
  });

  it('comes one level closer than a frame when the two points are near', () => {
    const map = mapOf();
    followView(map, {
      points: [SOUTH, { ...SOUTH, latitude: SOUTH.latitude + 0.0001 }],
      coveredBottom: 0,
    });
    expect(map.getZoom()).toBe(18);
  });
});
