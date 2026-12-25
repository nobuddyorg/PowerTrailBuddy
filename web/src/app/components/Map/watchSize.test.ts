// @vitest-environment jsdom
import L from 'leaflet';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Coordinates } from '../../lib/geocache/types';
import { toLatLng } from './views';
import { watchSize, type Shown } from './watchSize';

const HERE = { latitude: 50.3, longitude: 8.9 };
const COVERED = 0.5;

// jsdom lays nothing out and observes no size, so the test does both.
const size = { width: 400, height: 700 };
let resized: () => void;
const disconnect = vi.fn();
let map: L.Map;

function resizeTo(width: number, height: number, viewportHeight: number) {
  Object.assign(size, { width, height });
  window.innerHeight = viewportHeight;
  resized();
}

const placeOf = (point: Coordinates) =>
  map.latLngToContainerPoint(toLatLng(point));
const place = () => placeOf(HERE);

const pointAt = (x: number, y: number): Coordinates => {
  const { lat, lng } = map.containerPointToLatLng([x, y]);
  return { latitude: lat, longitude: lng };
};

const movedOnFrom = (...points: Coordinates[]): Shown => ({
  points,
  again: vi.fn(),
  movedOn: true,
});

const watch = (shown?: Shown, coveredBottom = () => COVERED) =>
  watchSize(map, { coveredBottom, lastShown: () => shown });

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  vi.stubGlobal('innerHeight', 760);
  Object.assign(size, { width: 400, height: 700 });
  const container = document.createElement('div');
  Object.defineProperties(container, {
    clientWidth: { get: () => size.width },
    clientHeight: { get: () => size.height },
  });
  map = L.map(container, { zoomAnimation: false, fadeAnimation: false });
  map.setView(toLatLng(HERE), 15);
  // Into the middle of the 320 px the overlay leaves.
  map.panBy([0, 190], { animate: false });
});

afterEach(() => {
  map.remove();
  vi.unstubAllGlobals();
  disconnect.mockClear();
});

it('keeps what was in the middle in sight there as the phone is turned, at the same zoom', () => {
  watch();
  expect(place()).toMatchObject({ x: 200, y: 160 });
  resizeTo(800, 340, 400);
  expect(map.getSize()).toMatchObject({ x: 800, y: 340 });
  expect(place()).toMatchObject({ x: 400, y: 70 });
  resizeTo(400, 700, 760);
  expect(place()).toMatchObject({ x: 200, y: 160 });
  expect(map.getZoom()).toBe(15);
});

it('goes by what the overlay covered last, also when that changed since the map had its size', () => {
  let covered = 0.1;
  const { coverChanged } = watch(undefined, () => covered);
  covered = COVERED;
  coverChanged();
  resizeTo(800, 340, 400);
  expect(place()).toMatchObject({ x: 400, y: 70 });
});

it('goes by what was covered before a turn that changes it too', () => {
  let covered = COVERED;
  const { coverChanged } = watch(undefined, () => covered);
  covered = 0;
  Object.assign(size, { width: 1100, height: 700 });
  coverChanged();
  resized();
  expect(place()).toMatchObject({ x: 550, y: 350 });
});

it('shows what the app last showed again, where the user has not moved on', () => {
  const shown = { points: [HERE], again: vi.fn(), movedOn: false };
  watch(shown);
  resizeTo(800, 340, 400);
  expect(shown.again).toHaveBeenCalledExactlyOnceWith({ animate: false });
  // Left to that: only measured again, the centre kept.
  expect(place()).toMatchObject({ x: 400, y: -20 });
});

it('keeps in sight what the app showed and the user, having moved on, still saw', () => {
  const low = pointAt(200, 310);
  const lower = pointAt(230, 315);
  const shown = movedOnFrom(low, lower);
  watch(shown);
  resizeTo(800, 340, 400);
  for (const { x, y } of [placeOf(low), placeOf(lower)]) {
    expect(x).toBeGreaterThan(0);
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(140);
  }
  expect(shown.again).not.toHaveBeenCalled();
  expect(map.getZoom()).toBe(15);
});

it('keeps the first of it in sight where there is no room for all', () => {
  const first = pointAt(200, 10);
  watch(movedOnFrom(first, pointAt(200, 310)));
  resizeTo(800, 340, 400);
  expect(placeOf(first).y).toBeGreaterThan(0);
  expect(placeOf(first).y).toBeLessThan(140);
});

it('does not bring back what the user had moved out of sight', () => {
  watch(movedOnFrom(HERE, pointAt(200, 330)));
  resizeTo(800, 340, 400);
  expect(place()).toMatchObject({ x: 400, y: 70 });
});

it('only measures the map again when a keyboard takes some of its height', () => {
  const shown = { points: [HERE], again: vi.fn(), movedOn: false };
  watch(shown);
  resizeTo(400, 500, 560);
  expect(map.getSize().y).toBe(500);
  expect(shown.again).not.toHaveBeenCalled();
});

it('stops watching', () => {
  watch().stop();
  expect(disconnect).toHaveBeenCalledTimes(1);
});
