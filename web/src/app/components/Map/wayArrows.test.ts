// @vitest-environment jsdom
import L from 'leaflet';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { drawWayArrows } from './wayArrows';

// Three legs of about 71 m eastwards: some 95 pixels each at zoom 17, too few for an arrow at 14.
const WAY = [0, 1, 2, 3].map((step) => ({
  latitude: 50.3,
  longitude: 8.9 + step * 0.001,
}));

let map: L.Map;
const arrows = () => [
  ...map.getContainer().querySelectorAll<HTMLElement>('.ptb-arrow'),
];

beforeEach(() => {
  const container = document.createElement('div');
  // jsdom lays nothing out, so the container says its size itself.
  Object.defineProperties(container, {
    clientWidth: { value: 400 },
    clientHeight: { value: 300 },
  });
  map = L.map(container, { zoomAnimation: false, fadeAnimation: false });
  map.setView([50.3, 8.9015], 17, { animate: false });
});

afterEach(() => {
  map.remove();
});

describe('drawWayArrows', () => {
  it('points an arrow along every leg', () => {
    drawWayArrows({ L, map }, WAY);
    expect(arrows().map((arrow) => arrow.style.transform)).toEqual(
      Array(3).fill('rotate(0deg)'),
    );
  });

  it('draws them anew for each view', () => {
    drawWayArrows({ L, map }, WAY);
    map.setZoom(14, { animate: false });
    expect(arrows()).toHaveLength(0);
    map.setZoom(17, { animate: false });
    expect(arrows()).toHaveLength(3);
  });

  it('takes them away for good once stopped', () => {
    const stop = drawWayArrows({ L, map }, WAY);
    stop();
    expect(arrows()).toHaveLength(0);
    map.setZoom(16, { animate: false });
    expect(arrows()).toHaveLength(0);
  });
});
