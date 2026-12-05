/** Geometry for Shaper: shapes in screen pixels, with rotation about their centre. */

export interface Vec {
  readonly x: number;
  readonly y: number;
}

export type ShapeKind = 'rect' | 'rounded' | 'circle' | 'ellipse';

export interface Shape {
  readonly id: string;
  readonly kind: ShapeKind;
  /** Centre, screen pixels. */
  readonly x: number;
  readonly y: number;
  /** Width and height, screen pixels. A circle has w === h. */
  readonly w: number;
  readonly h: number;
  /** Rotation about the centre, radians. */
  readonly angle: number;
  /** Fill color, or none. */
  readonly fill?: string;
}

/** Corner radius of a rounded rectangle, capped for small shapes. */
export const CORNER_RADIUS = 16;
export const MIN_SIZE = 20;
export const MAX_SIZE = 4000;
/** Two-hand rotation: turns smaller than this count as none. */
export const ROTATE_DEADZONE = (5 * Math.PI) / 180;
/** Two-hand rotation: snap to a multiple of 90° when this close to it. */
export const ROTATE_SNAP = (5 * Math.PI) / 180;
/** Two-hand resize: an axis whose starting hand distance is below this keeps its size. */
export const RESIZE_MIN_SPAN = 80;

export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
export const len = (v: Vec): number => Math.hypot(v.x, v.y);
export const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);

export function rotate(v: Vec, angle: number): Vec {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
}

/** Wraps an angle to (-π, π]. */
export function wrapAngle(a: number): number {
  let r = a % (2 * Math.PI);
  if (r <= -Math.PI) r += 2 * Math.PI;
  if (r > Math.PI) r -= 2 * Math.PI;
  return r;
}

export function cornerRadius(shape: Pick<Shape, 'w' | 'h'>): number {
  return Math.min(CORNER_RADIUS, shape.w / 2, shape.h / 2);
}

/** A screen point in the shape's own frame: origin at its centre, axes along its sides. */
export function toLocal(shape: Shape, p: Vec): Vec {
  return rotate({ x: p.x - shape.x, y: p.y - shape.y }, -shape.angle);
}

export function toScreen(shape: Shape, p: Vec): Vec {
  const r = rotate(p, shape.angle);
  return { x: r.x + shape.x, y: r.y + shape.y };
}

/** Is the screen point inside the shape (filled or not)? */
export function contains(shape: Shape, p: Vec): boolean {
  const l = toLocal(shape, p);
  const a = shape.w / 2;
  const b = shape.h / 2;
  if (shape.kind === 'circle' || shape.kind === 'ellipse') {
    return (l.x / a) ** 2 + (l.y / b) ** 2 <= 1;
  }
  if (Math.abs(l.x) > a || Math.abs(l.y) > b) return false;
  if (shape.kind === 'rect') return true;
  const r = cornerRadius(shape);
  const cx = Math.abs(l.x) - (a - r);
  const cy = Math.abs(l.y) - (b - r);
  return cx <= 0 || cy <= 0 || cx * cx + cy * cy <= r * r;
}

/**
 * Where a ray from the shape's centre towards `toward` leaves the shape, in screen pixels.
 * Connectors start and end here, so they touch the borders.
 */
export function borderPoint(shape: Shape, toward: Vec): Vec {
  const d = toLocal(shape, toward);
  if (d.x === 0 && d.y === 0) return { x: shape.x, y: shape.y };
  const a = shape.w / 2;
  const b = shape.h / 2;
  let t: number;
  if (shape.kind === 'circle' || shape.kind === 'ellipse') {
    t = 1 / Math.sqrt((d.x / a) ** 2 + (d.y / b) ** 2);
  } else {
    t = Math.min(
      d.x === 0 ? Infinity : a / Math.abs(d.x),
      d.y === 0 ? Infinity : b / Math.abs(d.y),
    );
    if (shape.kind === 'rounded') {
      const r = cornerRadius(shape);
      const q = { x: d.x * t, y: d.y * t };
      if (Math.abs(q.x) > a - r && Math.abs(q.y) > b - r) {
        // The ray leaves through a rounded corner: intersect it with the corner's circle.
        const c = { x: Math.sign(q.x) * (a - r), y: Math.sign(q.y) * (b - r) };
        const dd = d.x * d.x + d.y * d.y;
        const dc = d.x * c.x + d.y * c.y;
        const cc = c.x * c.x + c.y * c.y - r * r;
        const disc = dc * dc - dd * cc;
        if (disc >= 0) t = (dc + Math.sqrt(disc)) / dd;
      }
    }
  }
  return toScreen(shape, { x: d.x * t, y: d.y * t });
}

/** Distance from a point to the segment a–b. */
export function segmentDistance(p: Vec, a: Vec, b: Vec): number {
  const ab = sub(b, a);
  const l2 = ab.x * ab.x + ab.y * ab.y;
  if (l2 === 0) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / l2));
  return dist(p, { x: a.x + ab.x * t, y: a.y + ab.y * t });
}

/** The three corners of an arrowhead whose tip is at `tip`, pointing away from `from`. */
export function arrowhead(from: Vec, tip: Vec, length = 14, halfWidth = 6): [Vec, Vec, Vec] {
  const d = sub(tip, from);
  const l = len(d) || 1;
  const u = { x: d.x / l, y: d.y / l };
  const base = { x: tip.x - u.x * length, y: tip.y - u.y * length };
  const n = { x: -u.y * halfWidth, y: u.x * halfWidth };
  return [tip, add(base, n), sub(base, n)];
}

const clampSize = (v: number) => Math.min(MAX_SIZE, Math.max(MIN_SIZE, v));

/** Applies the rotation dead zone and the snap to straight angles. */
export function rotatedAngle(start: number, turn: number): number {
  if (Math.abs(turn) < ROTATE_DEADZONE) return start;
  const angle = start + turn;
  const quarter = Math.PI / 2;
  const nearest = Math.round(angle / quarter) * quarter;
  return Math.abs(angle - nearest) <= ROTATE_SNAP ? wrapAngle(nearest) : wrapAngle(angle);
}

/**
 * Two-hand resize and rotate. `v0` is the vector between the two pinch points when the
 * gesture started, `v` the current one (screen pixels). The shape turns with the hands; its
 * width and height scale with the hands' distance along the shape's own axes, measured with
 * the turn taken out. A circle only scales.
 */
export function resizeRotate(start: Shape, v0: Vec, v: Vec): Pick<Shape, 'w' | 'h' | 'angle'> {
  if (start.kind === 'circle') {
    const l0 = len(v0);
    const size = clampSize(start.w * (l0 > 0 ? len(v) / l0 : 1));
    return { w: size, h: size, angle: start.angle };
  }
  const turn = wrapAngle(Math.atan2(v.y, v.x) - Math.atan2(v0.y, v0.x));
  const a0 = rotate(v0, -start.angle);
  const a = rotate(rotate(v, -turn), -start.angle);
  const sx = Math.abs(a0.x) >= RESIZE_MIN_SPAN ? Math.abs(a.x) / Math.abs(a0.x) : 1;
  const sy = Math.abs(a0.y) >= RESIZE_MIN_SPAN ? Math.abs(a.y) / Math.abs(a0.y) : 1;
  return {
    w: clampSize(start.w * sx),
    h: clampSize(start.h * sy),
    angle: rotatedAngle(start.angle, turn),
  };
}
