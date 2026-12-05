/** A point in screen (CSS pixel) or world coordinates. */
export interface Vec {
  readonly x: number;
  readonly y: number;
}

/**
 * Canvas view: a similarity transform from world to screen,
 * `screen = translate + rotate(rotation) · scale · world`.
 */
export interface View {
  readonly scale: number;
  /** Radians; positive turns clockwise on screen (y points down). */
  readonly rotation: number;
  readonly x: number;
  readonly y: number;
}

export const IDENTITY: View = { scale: 1, rotation: 0, x: 0, y: 0 };
export const MIN_SCALE = 0.2;
export const MAX_SCALE = 8;

function rotate(p: Vec, radians: number): Vec {
  const c = Math.cos(radians);
  const s = Math.sin(radians);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

export function toScreen(view: View, world: Vec): Vec {
  const r = rotate(world, view.rotation);
  return { x: view.x + r.x * view.scale, y: view.y + r.y * view.scale };
}

export function toWorld(view: View, screen: Vec): Vec {
  const local = { x: (screen.x - view.x) / view.scale, y: (screen.y - view.y) / view.scale };
  return rotate(local, -view.rotation);
}

/**
 * The view after a two-hand zoom: the screen content around `from` is scaled by `scale`,
 * rotated by `rotation` and moved to `to`. Scale is clamped to [MIN_SCALE, MAX_SCALE].
 */
export function zoomView(start: View, from: Vec, to: Vec, scale: number, rotation: number): View {
  const total = Math.min(MAX_SCALE, Math.max(MIN_SCALE, start.scale * scale));
  const k = total / start.scale;
  // screen' = to + R(rotation) · k · (screen - from), applied to the view's translation.
  const offset = rotate({ x: (start.x - from.x) * k, y: (start.y - from.y) * k }, rotation);
  return {
    scale: total,
    rotation: start.rotation + rotation,
    x: to.x + offset.x,
    y: to.y + offset.y,
  };
}

/** `[a, b, c, d, e, f]` for `CanvasRenderingContext2D.setTransform`, times `dpr`. */
export function canvasTransform(
  view: View,
  dpr = 1,
): [number, number, number, number, number, number] {
  const c = Math.cos(view.rotation) * view.scale * dpr;
  const s = Math.sin(view.rotation) * view.scale * dpr;
  return [c, s, -s, c, view.x * dpr, view.y * dpr];
}
