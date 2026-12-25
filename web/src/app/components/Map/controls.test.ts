// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import L from 'leaflet';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { addControls } from './controls';

const GERMAN = {
  attribution: 'OpenStreetMap-Mitwirkende',
  zoomIn: 'Hineinzoomen',
  zoomOut: 'Herauszoomen',
};
const ENGLISH = {
  attribution: 'OpenStreetMap contributors',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
};

let map: L.Map;

beforeEach(() => {
  const container = document.body.appendChild(document.createElement('div'));
  map = L.map(container, {
    attributionControl: false,
    zoomControl: false,
    zoomAnimation: false,
  }).setView([51, 10], 5);
});

afterEach(() => {
  map.remove();
  document.body.replaceChildren();
});

it("credits OpenStreetMap and names the buttons in the app's language, in the next one once changed", () => {
  const remove = addControls({ L, map }, { labels: GERMAN, onMove: vi.fn() });
  expect(
    screen.getByRole('link', { name: GERMAN.attribution }),
  ).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');

  remove();
  addControls({ L, map }, { labels: ENGLISH, onMove: vi.fn() });
  expect(screen.getByRole('link', { name: ENGLISH.attribution })).toBeVisible();
  expect(screen.queryByText(GERMAN.attribution)).not.toBeInTheDocument();
  expect(screen.getAllByRole('button').map((button) => button.title)).toEqual([
    ENGLISH.zoomIn,
    ENGLISH.zoomOut,
  ]);
});

it('tells of a zoom by hand until it is taken off', () => {
  const onMove = vi.fn();
  const remove = addControls({ L, map }, { labels: ENGLISH, onMove });
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
  expect(onMove).toHaveBeenCalledTimes(1);
  expect(map.getZoom()).toBe(6);
  remove();
  fireEvent.doubleClick(map.getContainer());
  expect(onMove).toHaveBeenCalledTimes(1);
});

it('can be taken off a map that is gone already', () => {
  const remove = addControls({ L, map }, { labels: ENGLISH, onMove: vi.fn() });
  map.remove();
  expect(remove).not.toThrow();
  map = L.map(document.createElement('div'));
});
