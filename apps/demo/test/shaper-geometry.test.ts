import { describe, expect, it } from 'vitest';
import {
  MIN_SIZE,
  arrowhead,
  borderPoint,
  contains,
  resizeRotate,
  rotatedAngle,
  segmentDistance,
} from '../src/shaper/geometry';
import type { Shape } from '../src/shaper/geometry';

const deg = (d: number) => (d * Math.PI) / 180;
const shape = (over: Partial<Shape> = {}): Shape => ({
  id: 's',
  kind: 'rect',
  x: 100,
  y: 100,
  w: 200,
  h: 100,
  angle: 0,
  ...over,
});

describe('contains', () => {
  it('tests rectangles, ellipses and rounded corners', () => {
    expect(contains(shape(), { x: 199, y: 149 })).toBe(true);
    expect(contains(shape(), { x: 201, y: 100 })).toBe(false);
    // The corner of the bounding box is outside an ellipse and a rounded rectangle.
    expect(contains(shape({ kind: 'ellipse' }), { x: 195, y: 145 })).toBe(false);
    expect(contains(shape({ kind: 'ellipse' }), { x: 190, y: 100 })).toBe(true);
    expect(contains(shape({ kind: 'rounded' }), { x: 199, y: 149 })).toBe(false);
    expect(contains(shape({ kind: 'rounded' }), { x: 199, y: 100 })).toBe(true);
  });

  it('follows the rotation', () => {
    const turned = shape({ angle: deg(90) }); // now 100 wide, 200 tall
    expect(contains(turned, { x: 100, y: 190 })).toBe(true);
    expect(contains(turned, { x: 190, y: 100 })).toBe(false);
  });
});

describe('borderPoint', () => {
  it('finds where a ray from the centre leaves each kind of shape', () => {
    const right = { x: 1000, y: 100 };
    expect(borderPoint(shape(), right)).toEqual({ x: 200, y: 100 });
    const p = borderPoint(shape({ kind: 'ellipse' }), { x: 100, y: 1000 });
    expect(p.x).toBeCloseTo(100);
    expect(p.y).toBeCloseTo(150);
    const c = borderPoint(shape({ kind: 'circle', w: 100, h: 100 }), { x: 200, y: 200 });
    expect(Math.hypot(c.x - 100, c.y - 100)).toBeCloseTo(50);
  });

  it('cuts rounded corners and follows the rotation', () => {
    const sq = shape({ kind: 'rounded', w: 100, h: 100 });
    const corner = borderPoint(sq, { x: 200, y: 200 });
    // Inside the square's corner (150,150) by the rounding.
    expect(corner.x).toBeLessThan(150);
    expect(Math.hypot(corner.x - 134, corner.y - 134)).toBeCloseTo(16);
    const turned = borderPoint(shape({ angle: deg(90) }), { x: 100, y: 1000 });
    expect(turned.x).toBeCloseTo(100);
    expect(turned.y).toBeCloseTo(200);
  });
});

describe('segments and arrowheads', () => {
  it('measures distance to a segment', () => {
    expect(segmentDistance({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(3);
    expect(segmentDistance({ x: 13, y: 4 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5);
  });

  it('points the arrowhead along the line', () => {
    const [tip, a, b] = arrowhead({ x: 0, y: 0 }, { x: 100, y: 0 });
    expect(tip).toEqual({ x: 100, y: 0 });
    expect(a.x).toBeCloseTo(86);
    expect(b.x).toBeCloseTo(86);
    expect(a.y).toBeCloseTo(-b.y);
  });
});

describe('resizeRotate', () => {
  const s = shape();

  it('scales width and height separately; a short axis keeps its size', () => {
    // Hands level: only the width changes.
    expect(resizeRotate(s, { x: 200, y: 0 }, { x: 300, y: 0 })).toEqual({
      w: 300,
      h: 100,
      angle: 0,
    });
    // Hands one above the other: only the height changes.
    const tall = resizeRotate(s, { x: 0, y: 100 }, { x: 0, y: 200 });
    expect(tall.w).toBe(200);
    expect(tall.h).toBeCloseTo(200);
    // Diagonal, moving apart along the same line: both change, no turn.
    const both = resizeRotate(s, { x: 100, y: 100 }, { x: 200, y: 200 });
    expect(both.w).toBeCloseTo(400);
    expect(both.h).toBeCloseTo(200);
    expect(both.angle).toBe(0);
  });

  it('clamps to the minimum size', () => {
    expect(resizeRotate(s, { x: 200, y: 0 }, { x: 1, y: 0 }).w).toBe(MIN_SIZE);
  });

  it('turns with the hands, without resizing on a pure turn', () => {
    const v0 = { x: 200, y: 0 };
    const v = { x: 200 * Math.cos(deg(30)), y: 200 * Math.sin(deg(30)) };
    const r = resizeRotate(s, v0, v);
    expect(r.angle).toBeCloseTo(deg(30));
    expect(r.w).toBeCloseTo(200);
    expect(r.h).toBe(100);
  });

  it('resizes along the shape own axes when it is rotated', () => {
    const turned = shape({ angle: deg(90) }); // width axis is vertical on screen
    const r = resizeRotate(turned, { x: 0, y: 100 }, { x: 0, y: 150 });
    expect(r.w).toBeCloseTo(300);
    expect(r.h).toBe(100);
  });

  it('scales a circle uniformly and never turns it', () => {
    const c = shape({ kind: 'circle', w: 100, h: 100 });
    expect(resizeRotate(c, { x: 100, y: 0 }, { x: 0, y: 150 })).toEqual({
      w: 150,
      h: 150,
      angle: 0,
    });
  });
});

describe('rotatedAngle', () => {
  it('ignores small turns and snaps to straight angles', () => {
    expect(rotatedAngle(0, deg(4))).toBe(0);
    expect(rotatedAngle(0, deg(20))).toBeCloseTo(deg(20));
    expect(rotatedAngle(0, deg(87))).toBeCloseTo(deg(90));
    expect(rotatedAngle(deg(20), deg(-17))).toBeCloseTo(0);
  });
});
