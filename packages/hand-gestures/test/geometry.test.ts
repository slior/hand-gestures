import { describe, expect, it } from 'vitest';
import {
  FINGERS,
  FINGER_CHAINS,
  LANDMARK,
  LANDMARK_COUNT,
  add,
  angleAt,
  angleBetween,
  centroid,
  cross,
  direction2D,
  distance,
  distance2D,
  dot,
  length,
  lerp,
  midpoint,
  normalize,
  point,
  scale,
  sub,
  wrapAngle,
} from '../src/geometry';
import { syntheticHand } from './helpers/synthetic-hand';

const { PI } = Math;

describe('landmark constants', () => {
  it('cover 21 unique indices 0..20', () => {
    const values = Object.values(LANDMARK);
    expect(values).toHaveLength(LANDMARK_COUNT);
    expect(new Set(values).size).toBe(LANDMARK_COUNT);
    expect(Math.min(...values)).toBe(0);
    expect(Math.max(...values)).toBe(20);
  });

  it('finger chains run base to tip and cover every non-wrist landmark once', () => {
    expect(FINGERS).toEqual(['thumb', 'index', 'middle', 'ring', 'pinky']);
    const all = FINGERS.flatMap((f) => FINGER_CHAINS[f]);
    expect(new Set(all).size).toBe(20);
    expect(all).not.toContain(LANDMARK.WRIST);
    expect(FINGER_CHAINS.index).toEqual([5, 6, 7, 8]);
    expect(FINGER_CHAINS.thumb[3]).toBe(LANDMARK.THUMB_TIP);
    for (const f of FINGERS) {
      const c = FINGER_CHAINS[f];
      expect(c[1] - c[0]).toBe(1);
      expect(c[3] - c[2]).toBe(1);
    }
  });
});

describe('vector ops', () => {
  const a = point(1, 2, 3);
  const b = point(4, 6, 3);

  it('point() defaults z to 0', () => {
    expect(point(1, 2)).toEqual({ x: 1, y: 2, z: 0 });
  });

  it('add, sub, scale', () => {
    expect(add(a, b)).toEqual({ x: 5, y: 8, z: 6 });
    expect(sub(b, a)).toEqual({ x: 3, y: 4, z: 0 });
    expect(scale(a, 2)).toEqual({ x: 2, y: 4, z: 6 });
  });

  it('dot and cross', () => {
    expect(dot(point(1, 0, 0), point(0, 1, 0))).toBe(0);
    expect(dot(a, a)).toBe(14);
    expect(cross(point(1, 0, 0), point(0, 1, 0))).toEqual({ x: 0, y: 0, z: 1 });
  });

  it('length and normalize', () => {
    expect(length(point(3, 4, 12))).toBe(13);
    const n = normalize(point(0, 3, 4));
    expect(length(n)).toBeCloseTo(1);
    expect(normalize(point(0, 0, 0))).toEqual({ x: 0, y: 0, z: 0 });
  });

  it('distance includes z from both points', () => {
    // Regression: a common bug drops the second point's z through operator precedence.
    expect(distance(point(0, 0, 1), point(0, 0, 4))).toBe(3);
    expect(distance(point(0, 0, 0), point(2, 3, 6))).toBe(7);
  });

  it('distance2D ignores z', () => {
    expect(distance2D(point(0, 0, 5), point(3, 4, -5))).toBe(5);
  });

  it('lerp, midpoint, centroid', () => {
    expect(lerp(a, b, 0)).toEqual(a);
    expect(lerp(a, b, 1)).toEqual(b);
    expect(midpoint(point(0, 0, 0), point(2, 4, 6))).toEqual({ x: 1, y: 2, z: 3 });
    expect(centroid([point(0, 0, 0), point(2, 0, 0), point(1, 3, 0)])).toEqual({
      x: 1,
      y: 1,
      z: 0,
    });
    expect(() => centroid([])).toThrow(RangeError);
  });
});

describe('angles', () => {
  it('angleBetween is 0..π and handles zero vectors', () => {
    expect(angleBetween(point(1, 0), point(1, 0))).toBe(0);
    expect(angleBetween(point(1, 0), point(0, 1))).toBeCloseTo(PI / 2);
    expect(angleBetween(point(1, 0), point(-1, 0))).toBeCloseTo(PI);
    expect(angleBetween(point(0, 0), point(1, 0))).toBe(0);
  });

  it('angleBetween stays finite for nearly parallel vectors', () => {
    const v = point(0.1, 0.2, 0.3);
    expect(Number.isNaN(angleBetween(v, scale(v, 3)))).toBe(false);
  });

  it('angleAt: straight joint is π, right angle is π/2', () => {
    expect(angleAt(point(0, 0), point(1, 0), point(2, 0))).toBeCloseTo(PI);
    expect(angleAt(point(0, 0), point(1, 0), point(1, 1))).toBeCloseTo(PI / 2);
  });

  it('direction2D uses image coordinates (y down)', () => {
    expect(direction2D(point(0, 0), point(1, 0))).toBe(0);
    expect(direction2D(point(0, 0), point(0, 1))).toBeCloseTo(PI / 2); // down
    expect(direction2D(point(0, 0), point(0, -1))).toBeCloseTo(-PI / 2); // up
  });

  it('wrapAngle maps to (-π, π]', () => {
    expect(wrapAngle(0)).toBe(0);
    expect(wrapAngle(3 * PI)).toBeCloseTo(PI);
    expect(wrapAngle(-PI)).toBeCloseTo(PI);
    expect(wrapAngle(PI / 2 + 2 * PI)).toBeCloseTo(PI / 2);
    expect(wrapAngle(-PI / 2 - 4 * PI)).toBeCloseTo(-PI / 2);
  });
});

describe('on a synthetic hand', () => {
  it('an extended finger is nearly straight at every joint', () => {
    const { landmarks } = syntheticHand();
    const [mcp, pip, dip, tip] = FINGER_CHAINS.index.map((i) => landmarks[i]!);
    expect(angleAt(mcp!, pip!, dip!)).toBeGreaterThan(PI * 0.9);
    expect(angleAt(pip!, dip!, tip!)).toBeGreaterThan(PI * 0.9);
  });

  it('a curled finger bends sharply', () => {
    const { landmarks } = syntheticHand({ curled: ['index'] });
    const [mcp, pip, dip] = FINGER_CHAINS.index.map((i) => landmarks[i]!);
    expect(angleAt(mcp!, pip!, dip!)).toBeLessThan(PI / 2);
  });

  it('distances scale with hand size', () => {
    const small = syntheticHand({ size: 0.1 }).landmarks;
    const big = syntheticHand({ size: 0.3 }).landmarks;
    const d = (l: typeof small) => distance(l[LANDMARK.WRIST]!, l[LANDMARK.MIDDLE_MCP]!);
    expect(d(small)).toBeCloseTo(0.1);
    expect(d(big) / d(small)).toBeCloseTo(3);
  });
});
