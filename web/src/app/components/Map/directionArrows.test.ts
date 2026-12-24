import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { directionArrows } from './directionArrows';

const VIEW = { x: 400, y: 200 };

describe('directionArrows', () => {
  it('points along each leg, from its middle', () => {
    const way = [
      { x: 100, y: 100 },
      { x: 200, y: 100 },
      { x: 200, y: 160 },
      { x: 100, y: 160 },
      { x: 100, y: 110 },
    ];
    expect(directionArrows(way, VIEW)).toEqual([
      { x: 150, y: 100, degrees: 0 },
      { x: 200, y: 130, degrees: 90 },
      { x: 150, y: 160, degrees: 180 },
      { x: 100, y: 135, degrees: -90 },
    ]);
  });

  it('leaves out a leg too short on the screen for an arrow between its markers', () => {
    const leg = (length: number) => [
      { x: 10, y: 10 },
      { x: 10 + length, y: 10 },
    ];
    expect(directionArrows(leg(40), VIEW)).toHaveLength(1);
    expect(directionArrows(leg(39.9), VIEW)).toEqual([]);
  });

  it('draws half a view beyond each side, and nothing farther out', () => {
    const middleAt = ([x, y]: number[]) => [
      { x: x - 30, y },
      { x: x + 30, y },
    ];
    const inside = [
      [-200, 100],
      [600, 100],
      [100, -100],
      [100, 300],
    ];
    const outside = [
      [-201, 100],
      [601, 100],
      [100, -101],
      [100, 301],
    ];
    for (const middle of inside)
      expect(directionArrows(middleAt(middle), VIEW)).toHaveLength(1);
    for (const middle of outside)
      expect(directionArrows(middleAt(middle), VIEW)).toEqual([]);
  });

  it('has nothing to show without a leg', () => {
    expect(directionArrows([], VIEW)).toEqual([]);
    expect(directionArrows([{ x: 1, y: 1 }], VIEW)).toEqual([]);
  });

  it('turns every arrow around, in place, for the way walked backwards', () => {
    const point = fc.record({
      x: fc.integer({ min: 0, max: 400 }),
      y: fc.integer({ min: 0, max: 200 }),
    });
    fc.assert(
      fc.property(fc.array(point, { maxLength: 8 }), (way) => {
        const there = directionArrows(way, VIEW);
        const back = directionArrows(way.toReversed(), VIEW).toReversed();
        expect(back).toHaveLength(there.length);
        back.forEach((arrow, index) => {
          const { x, y, degrees } = there[index];
          expect([arrow.x, arrow.y]).toEqual([x, y]);
          expect(Math.abs(arrow.degrees - degrees)).toBeCloseTo(180);
        });
      }),
    );
  });
});
