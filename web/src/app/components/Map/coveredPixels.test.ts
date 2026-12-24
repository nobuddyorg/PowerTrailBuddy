import { describe, expect, it } from 'vitest';

import { coveredPixels } from './coveredPixels';

describe('coveredPixels', () => {
  it("is the overlay's share of the viewport, which is taller than the map", () => {
    expect(
      coveredPixels({
        viewportHeight: 800,
        coveredBottom: 0.5,
        mapHeight: 700,
        edge: 32,
      }),
    ).toBe(400);
  });

  it('leaves 64 pixels between the edges on a map too short for the overlay', () => {
    expect(
      coveredPixels({
        viewportHeight: 360,
        coveredBottom: 0.55,
        mapHeight: 250,
        edge: 32,
      }),
    ).toBe(250 - 2 * 32 - 64);
  });

  it('is nothing on a map without room for even that', () => {
    expect(
      coveredPixels({
        viewportHeight: 360,
        coveredBottom: 0.55,
        mapHeight: 100,
        edge: 32,
      }),
    ).toBe(0);
  });
});
