import { expect, type Locator, type Page } from '@playwright/test';

import { panelOf } from './panel';

interface MapView {
  (): Locator;
  do: {
    /** Waits until tiles have failed and none is still loading. */
    awaitFailedTiles(): Promise<void>;
    /** Drags the map down by hand, this far. */
    dragDown(pixels: number): Promise<void>;
    locate(): Promise<void>;
    openTrailByBadge(index: number): Promise<void>;
    /** Taps the map exactly at `point`, once the map is at rest. */
    tapAt(point: { latitude: number; longitude: number }): Promise<void>;
    /** Taps where the line from the position to the walk's target goes on beyond it, by this share of its length: caches have no element of their own. */
    tapBeyondTarget(share: number): Promise<void>;
    zoomOut(): Promise<void>;
    /** Zooms out by hand until the map shows `level`. */
    zoomOutTo(level: number): Promise<void>;
  };
  locators: {
    /** OpenStreetMap's credit, which its tile policy wants in sight. */
    attribution: Locator;
    badges: Locator;
    locate: Locator;
    otherCaches: Locator;
    position: Locator;
    target: Locator;
    tiles: Locator;
    loadedTiles: Locator;
    /** Tiles that did not load, or not yet. */
    missingTiles: Locator;
    zoomOut: Locator;
  };
  /** Where the arrows along a walk's line point: degrees clockwise from east, one per arrow. */
  arrowDirections(): Promise<number[]>;
  /** The zoom level the map has come to rest at. */
  settledZoom(): Promise<number>;
}

// Leaflet's own zoom animation takes 250 ms; a level seen twice this far apart is where the map rests.
const SETTLE_MS = 400;

// Leaflet writes the zoom into no attribute, but every tile's URL is `{z}/{x}/{y}.png`.
const TILE_ADDRESS = /\/(\d+)\/(\d+)\/(\d+)\.png$/;

/** A point's place in the tile grid of `level`, in tiles from its top left corner (Web Mercator). */
function tileGridPlace(
  { latitude, longitude }: { latitude: number; longitude: number },
  level: number,
) {
  const radians = (latitude * Math.PI) / 180;
  const tiles = 2 ** level;
  return {
    x: ((longitude + 180) / 360) * tiles,
    y: ((1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2) * tiles,
  };
}

/** The Leaflet map behind the panel, or above the walk. */
export function initMap(page: Page): MapView {
  const root = page.getByTestId('map');
  // Leaflet's own DOM (tiles, the divIcon badges, the position dot) is reached by class; caches are drawn on a canvas.
  const locators = {
    attribution: root.locator('.leaflet-control-attribution'),
    badges: root.locator('.ptb-badge'),
    locate: page.getByTestId('locate'),
    otherCaches: page.getByTestId('toggle-other-caches'),
    position: root.locator('.ptb-position'),
    target: root.locator('.ptb-target-pulse'),
    tiles: root.locator('img.leaflet-tile'),
    loadedTiles: root.locator('img.leaflet-tile-loaded'),
    missingTiles: root.locator('img.leaflet-tile:not(.leaflet-tile-loaded)'),
    zoomOut: root.locator('.leaflet-control-zoom-out'),
  };
  const tileLevel = async () => {
    const tiles = await locators.tiles.evaluateAll((images) =>
      images.map((image) => ({
        src: (image as HTMLImageElement).src,
        // The level the map is at lies on top; on a slow machine Leaflet leaves the last one's tiles below it, or drops one while it is read.
        height: Number(image.parentElement?.style.zIndex ?? 0),
      })),
    );
    const [top] = tiles.sort((one, other) => other.height - one.height);
    return Number(TILE_ADDRESS.exec(top?.src)?.[1]);
  };
  const settledZoom = async () => {
    let seen = Number.NaN;
    await expect
      .poll(
        async () => {
          const previous = seen;
          seen = await tileLevel();
          return seen === previous;
        },
        { intervals: [SETTLE_MS] },
      )
      .toBe(true);
    return seen;
  };
  const zoomOut = async () => {
    const before = await settledZoom();
    await locators.zoomOut.click();
    await expect.poll(tileLevel).toBe(before - 1);
  };

  const centreOf = async (element: Locator) => {
    const { x, y, width, height } = (await element.boundingBox())!;
    return { x: x + width / 2, y: y + height / 2 };
  };
  const interactions = {
    dragDown: async (pixels: number) => {
      await settledZoom();
      const box = (await root.boundingBox())!;
      // Near the left edge, clear of the buttons and the trails.
      const x = box.x + 20;
      const y = box.y + 60;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + pixels, { steps: 8 });
      // Let go at rest: Leaflet flings the map on after a quick drag, how far depends on the machine.
      await settledZoom();
      await page.mouse.up();
    },
    awaitFailedTiles: async () => {
      // A failed image is as complete as a loaded one; only one still on its way is not.
      await expect
        .poll(() =>
          locators.missingTiles.evaluateAll(
            (tiles) =>
              tiles.length > 0 &&
              tiles.every((tile) => (tile as HTMLImageElement).complete),
          ),
        )
        .toBe(true);
    },
    locate: async () => {
      await locators.locate.click();
    },
    openTrailByBadge: async (index: number) => {
      await locators.badges.nth(index).click();
      await expect(panelOf(page).getByTestId('trail-detail')).toBeVisible();
    },
    tapAt: async (point: { latitude: number; longitude: number }) => {
      await settledZoom();
      // Any tile gives the map's place: its URL names its spot in the grid, its box where that is on screen.
      const tile = await locators.loadedTiles.first().evaluate((image) => {
        const { x, y, width, height } = image.getBoundingClientRect();
        return { src: (image as HTMLImageElement).src, x, y, width, height };
      });
      const [level, column, row] = TILE_ADDRESS.exec(tile.src)!
        .slice(1)
        .map(Number);
      const place = tileGridPlace(point, level);
      await page.mouse.click(
        tile.x + (place.x - column) * tile.width,
        tile.y + (place.y - row) * tile.height,
      );
    },
    tapBeyondTarget: async (share: number) => {
      await settledZoom();
      const from = await centreOf(locators.position);
      const target = await centreOf(locators.target);
      await page.mouse.click(
        target.x + (target.x - from.x) * share,
        target.y + (target.y - from.y) * share,
      );
    },
    zoomOut,
    zoomOutTo: async (level: number) => {
      while ((await settledZoom()) > level) await zoomOut();
    },
  };
  const arrowDirections = async () => {
    // Drawn anew once the map has come to rest.
    await settledZoom();
    const turns = await root
      .locator('.ptb-arrow')
      .evaluateAll((arrows) => arrows.map((arrow) => arrow.style.transform));
    // `rotate(-90deg)` and `rotate(270deg)` point the same way.
    return turns.map(
      (turn) =>
        (Math.round(parseFloat(turn.slice('rotate('.length))) + 360) % 360,
    );
  };
  return Object.assign(() => root, {
    arrowDirections,
    locators,
    do: interactions,
    settledZoom,
  });
}
