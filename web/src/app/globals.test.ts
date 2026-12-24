import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(__dirname, 'globals.css'), 'utf8');

/** WCAG 2.2's relative luminance of a palette colour. */
function luminance(name: string): number {
  const hex = new RegExp(`--${name}: #([0-9a-f]{6});`).exec(css)![1];
  const [red, green, blue] = [0, 2, 4].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(one: string, other: string): number {
  const [dark, light] = [luminance(one), luminance(other)].sort(
    (a, b) => a - b,
  );
  return (light + 0.05) / (dark + 0.05);
}

const SURFACES = ['card', 'background', 'muted'];

describe('the palette', () => {
  it.each(SURFACES)('sets a field off from %s (WCAG 1.4.11)', (surface) => {
    expect(contrast('field-border', surface)).toBeGreaterThanOrEqual(3);
  });

  // Axe checks no placeholder, and the search box's is its only visible label.
  it.each(SURFACES)('keeps placeholders readable on %s', (surface) => {
    expect(contrast('muted-foreground', surface)).toBeGreaterThanOrEqual(4.5);
  });
});
