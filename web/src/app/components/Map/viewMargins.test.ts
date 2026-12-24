import { describe, expect, it } from 'vitest';

import { viewMargins } from './viewMargins';

describe('viewMargins', () => {
  it("covers the overlay's share of the viewport, which is taller than the map", () => {
    expect(
      viewMargins({
        viewportHeight: 800,
        coveredBottom: 0.5,
        mapHeight: 700,
        edge: 32,
      }),
    ).toEqual({ covered: 400, edge: 32 });
  });

  it('leaves 64 pixels clear on a map too short for the overlay, half of them inside the edges', () => {
    expect(
      viewMargins({
        viewportHeight: 360,
        coveredBottom: 0.55,
        mapHeight: 250,
        edge: 32,
      }),
    ).toEqual({ covered: 186, edge: 16 });
  });

  it('narrows the edge on a short map that nothing covers', () => {
    expect(
      viewMargins({
        viewportHeight: 360,
        coveredBottom: 0,
        mapHeight: 130,
        edge: 64,
      }),
    ).toEqual({ covered: 0, edge: 32.5 });
  });

  it('never counts less than nothing as covered', () => {
    expect(
      viewMargins({
        viewportHeight: 360,
        coveredBottom: 0.55,
        mapHeight: 40,
        edge: 32,
      }),
    ).toEqual({ covered: 0, edge: 10 });
  });
});
