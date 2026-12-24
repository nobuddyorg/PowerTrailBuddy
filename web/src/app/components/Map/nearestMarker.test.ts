import { describe, expect, it } from 'vitest';

import { nearestMarker } from './nearestMarker';
import type { MapMarker } from './types';

const at = (code: string, latitude: number): MapMarker => ({
  code,
  latitude,
  longitude: 9.5,
  tone: 'trail',
  color: '#123456',
  warning: false,
  label: code,
});
const tapAt = (latitude: number) => (marker: MapMarker) =>
  Math.abs(marker.latitude - latitude);

describe('nearestMarker', () => {
  it('picks the closest marker wherever it is in the list', () => {
    const markers = [at('GCA', 1), at('GCB', 2), at('GCC', 3)];
    expect(nearestMarker(markers, tapAt(1.1)).code).toBe('GCA');
    expect(nearestMarker(markers, tapAt(2.1)).code).toBe('GCB');
    expect(nearestMarker(markers, tapAt(2.9)).code).toBe('GCC');
  });

  it('picks the upper of two markers in one place', () => {
    const markers = [at('GCUNDER', 2), at('GCUPPER', 2), at('GCFAR', 5)];
    expect(nearestMarker(markers, tapAt(2)).code).toBe('GCUPPER');
  });
});
