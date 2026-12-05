/**
 * Geometry helpers for hand landmarks.
 *
 * All functions are pure and allocation-light. Points are plain `{ x, y, z }` objects so they
 * work with tracker output, smoothed landmarks and world coordinates alike.
 */

/** A point or vector in 3D. `z` is relative depth for image landmarks, meters for world ones. */
export interface Point3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Number of landmarks per hand. */
export const LANDMARK_COUNT = 21;

/**
 * Landmark indices, in the order hand trackers (MediaPipe) report them.
 *
 * ```
 * 0 wrist
 * 1-4   thumb:  CMC, MCP, IP, TIP
 * 5-8   index:  MCP, PIP, DIP, TIP
 * 9-12  middle: MCP, PIP, DIP, TIP
 * 13-16 ring:   MCP, PIP, DIP, TIP
 * 17-20 pinky:  MCP, PIP, DIP, TIP
 * ```
 */
export const LANDMARK = {
  WRIST: 0,
  THUMB_CMC: 1,
  THUMB_MCP: 2,
  THUMB_IP: 3,
  THUMB_TIP: 4,
  INDEX_MCP: 5,
  INDEX_PIP: 6,
  INDEX_DIP: 7,
  INDEX_TIP: 8,
  MIDDLE_MCP: 9,
  MIDDLE_PIP: 10,
  MIDDLE_DIP: 11,
  MIDDLE_TIP: 12,
  RING_MCP: 13,
  RING_PIP: 14,
  RING_DIP: 15,
  RING_TIP: 16,
  PINKY_MCP: 17,
  PINKY_PIP: 18,
  PINKY_DIP: 19,
  PINKY_TIP: 20,
} as const;

/** Name of a landmark, e.g. `'INDEX_TIP'`. */
export type LandmarkName = keyof typeof LANDMARK;

/** Index of a landmark, `0`..`20`. */
export type LandmarkIndex = (typeof LANDMARK)[LandmarkName];

/** The five fingers, thumb first. */
export type FingerName = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';

/** All fingers, thumb first. */
export const FINGERS: readonly FingerName[] = ['thumb', 'index', 'middle', 'ring', 'pinky'];

/** Four landmark indices along a finger, from the base joint to the tip. */
export type FingerChain = readonly [LandmarkIndex, LandmarkIndex, LandmarkIndex, LandmarkIndex];

/**
 * Landmark chains per finger, base to tip. For the thumb that is CMC, MCP, IP, TIP; for the
 * other fingers MCP, PIP, DIP, TIP.
 */
export const FINGER_CHAINS: Readonly<Record<FingerName, FingerChain>> = {
  thumb: [LANDMARK.THUMB_CMC, LANDMARK.THUMB_MCP, LANDMARK.THUMB_IP, LANDMARK.THUMB_TIP],
  index: [LANDMARK.INDEX_MCP, LANDMARK.INDEX_PIP, LANDMARK.INDEX_DIP, LANDMARK.INDEX_TIP],
  middle: [LANDMARK.MIDDLE_MCP, LANDMARK.MIDDLE_PIP, LANDMARK.MIDDLE_DIP, LANDMARK.MIDDLE_TIP],
  ring: [LANDMARK.RING_MCP, LANDMARK.RING_PIP, LANDMARK.RING_DIP, LANDMARK.RING_TIP],
  pinky: [LANDMARK.PINKY_MCP, LANDMARK.PINKY_PIP, LANDMARK.PINKY_DIP, LANDMARK.PINKY_TIP],
};

/** Creates a point. `z` defaults to 0. */
export function point(x: number, y: number, z = 0): Point3 {
  return { x, y, z };
}

/** `a + b` */
export function add(a: Point3, b: Point3): Point3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

/** `a - b`, i.e. the vector from `b` to `a`. */
export function sub(a: Point3, b: Point3): Point3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

/** `v * k` */
export function scale(v: Point3, k: number): Point3 {
  return { x: v.x * k, y: v.y * k, z: v.z * k };
}

/** Dot product. */
export function dot(a: Point3, b: Point3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/** Cross product `a × b`. */
export function cross(a: Point3, b: Point3): Point3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

/** Euclidean length of a vector (3D). */
export function length(v: Point3): number {
  return Math.hypot(v.x, v.y, v.z);
}

/** Euclidean distance between two points, including `z`. */
export function distance(a: Point3, b: Point3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/** Euclidean distance in the image plane, ignoring `z`. */
export function distance2D(a: Point3, b: Point3): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Unit vector in the direction of `v`. Returns the zero vector for a zero-length input. */
export function normalize(v: Point3): Point3 {
  const len = length(v);
  return len === 0 ? { x: 0, y: 0, z: 0 } : scale(v, 1 / len);
}

/** Linear interpolation: `t = 0` gives `a`, `t = 1` gives `b`. */
export function lerp(a: Point3, b: Point3, t: number): Point3 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}

/** Point halfway between `a` and `b`. */
export function midpoint(a: Point3, b: Point3): Point3 {
  return lerp(a, b, 0.5);
}

/** Average of a non-empty list of points. Throws on an empty list. */
export function centroid(points: readonly Point3[]): Point3 {
  if (points.length === 0) throw new RangeError('centroid() needs at least one point');
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of points) {
    x += p.x;
    y += p.y;
    z += p.z;
  }
  const n = points.length;
  return { x: x / n, y: y / n, z: z / n };
}

/**
 * Angle between two vectors in radians, `0`..`π`. Returns `0` if either vector has zero
 * length.
 */
export function angleBetween(a: Point3, b: Point3): number {
  const la = length(a);
  const lb = length(b);
  if (la === 0 || lb === 0) return 0;
  // Clamp to guard against floating-point drift just outside [-1, 1].
  const cos = Math.min(1, Math.max(-1, dot(a, b) / (la * lb)));
  return Math.acos(cos);
}

/**
 * Angle at `vertex` formed by the segments to `a` and `b`, in radians, `0`..`π`.
 * A straight joint (a, vertex, b in a line) gives `π`; a fully folded one gives `0`.
 */
export function angleAt(a: Point3, vertex: Point3, b: Point3): number {
  return angleBetween(sub(a, vertex), sub(b, vertex));
}

/**
 * Direction of the segment `from → to` in the image plane, in radians, `-π`..`π`.
 * `0` points along +x (right); with image coordinates (`y` down), `π/2` points down.
 */
export function direction2D(from: Point3, to: Point3): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

/** Wraps an angle in radians to `-π`..`π`. Useful for differences between directions. */
export function wrapAngle(radians: number): number {
  const twoPi = 2 * Math.PI;
  const wrapped = ((((radians + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
  // Map -π to π so both ends of the range are consistent.
  return wrapped === -Math.PI ? Math.PI : wrapped;
}
