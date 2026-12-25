// @vitest-environment jsdom
import L from 'leaflet';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { toLatLng } from './views';
import { watchSize } from './watchSize';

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

const place = () => map.latLngToContainerPoint(toLatLng(HERE));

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
  watchSize(map, { coveredBottom: () => COVERED, showAgain: () => false });
  expect(place()).toMatchObject({ x: 200, y: 160 });
  resizeTo(800, 340, 400);
  expect(map.getSize()).toMatchObject({ x: 800, y: 340 });
  expect(place()).toMatchObject({ x: 400, y: 70 });
  resizeTo(400, 700, 760);
  expect(place()).toMatchObject({ x: 200, y: 160 });
  expect(map.getZoom()).toBe(15);
});

it('shows what the app last showed instead, where the user has not moved on', () => {
  const showAgain = vi.fn(() => true);
  watchSize(map, { coveredBottom: () => COVERED, showAgain });
  resizeTo(800, 340, 400);
  expect(showAgain).toHaveBeenCalledTimes(1);
  // Left to that: only measured again, the centre kept.
  expect(place()).toMatchObject({ x: 400, y: -20 });
});

it('only measures the map again when a keyboard takes some of its height', () => {
  const showAgain = vi.fn(() => true);
  watchSize(map, { coveredBottom: () => COVERED, showAgain });
  resizeTo(400, 500, 560);
  expect(map.getSize().y).toBe(500);
  expect(showAgain).not.toHaveBeenCalled();
});

it('stops watching', () => {
  watchSize(map, { coveredBottom: () => 0, showAgain: () => true })();
  expect(disconnect).toHaveBeenCalledTimes(1);
});
