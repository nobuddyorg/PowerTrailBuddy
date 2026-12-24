import type { LayerGroup } from 'leaflet';
import { describe, expect, it } from 'vitest';

import { stackAtBottom } from './stacking';

// A canvas of named shapes, lowest first, that moves one to the back as Leaflet's does.
function fakeCanvas(drawn: string[]) {
  const order = [...drawn];
  const group = (...names: string[]) =>
    ({
      getLayers: () =>
        names.map((name) => ({
          bringToBack: () => {
            order.splice(order.indexOf(name), 1);
            order.unshift(name);
          },
        })),
    }) as unknown as LayerGroup;
  return { order, group };
}

describe('stackAtBottom', () => {
  it('puts the groups under everything else, the first one lowest, each in its own order', () => {
    const { order, group } = fakeCanvas([
      'guide',
      'marker 1',
      'marker 2',
      'dot 1',
      'dot 2',
      'line 1',
      'line 2',
    ]);
    stackAtBottom(
      group('line 1', 'line 2'),
      group('guide'),
      group('dot 1', 'dot 2'),
    );
    expect(order).toEqual([
      'line 1',
      'line 2',
      'guide',
      'dot 1',
      'dot 2',
      'marker 1',
      'marker 2',
    ]);
  });

  it('leaves the rest alone when a group is empty', () => {
    const { order, group } = fakeCanvas(['marker', 'line']);
    stackAtBottom(group('line'), group());
    expect(order).toEqual(['line', 'marker']);
  });
});
