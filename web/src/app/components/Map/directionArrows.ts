export interface ScreenPoint {
  x: number;
  y: number;
}

interface DirectionArrow extends ScreenPoint {
  /** Clockwise on the screen from pointing right. */
  degrees: number;
}

// On a shorter leg the arrow would sit on the markers at its ends.
const MIN_LEG_PIXELS = 40;

// Drawn this share of the view beyond each side too, so a small pan finds its arrows there.
const MARGIN = 0.5;

/** An arrow in the middle of every leg of the way that is long enough on the screen and in or near the view, given in the view's pixels. */
export function directionArrows(
  way: readonly ScreenPoint[],
  view: ScreenPoint,
): DirectionArrow[] {
  const near = (position: number, size: number) =>
    position >= -MARGIN * size && position <= (1 + MARGIN) * size;
  return way.slice(1).flatMap((end, index) => {
    const start = way[index];
    const [right, down] = [end.x - start.x, end.y - start.y];
    if (Math.hypot(right, down) < MIN_LEG_PIXELS) return [];
    const [x, y] = [start.x + right / 2, start.y + down / 2];
    if (!near(x, view.x) || !near(y, view.y)) return [];
    return [{ x, y, degrees: (Math.atan2(down, right) * 180) / Math.PI }];
  });
}
