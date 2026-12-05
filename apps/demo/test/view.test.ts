import { describe, expect, it } from 'vitest';
import {
  IDENTITY,
  MAX_SCALE,
  canvasTransform,
  toScreen,
  toWorld,
  zoomView,
} from '../src/draw/view';

const close = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  expect(a.x).toBeCloseTo(b.x, 6);
  expect(a.y).toBeCloseTo(b.y, 6);
};

describe('view transform', () => {
  it('toWorld inverts toScreen', () => {
    const view = { scale: 2.5, rotation: 0.7, x: 40, y: -12 };
    const w = { x: 13, y: 7 };
    close(toWorld(view, toScreen(view, w)), w);
  });

  it('zoomView keeps the content under the hands following them', () => {
    const from = { x: 100, y: 100 };
    const to = { x: 150, y: 120 };
    const worldAtFrom = toWorld(IDENTITY, from);
    const v = zoomView(IDENTITY, from, to, 2, Math.PI / 4);
    // The world point that was under the start center is now under the new center.
    close(toScreen(v, worldAtFrom), to);
    expect(v.scale).toBe(2);
    expect(v.rotation).toBeCloseTo(Math.PI / 4);
    // A point 10px right of the start center ends 20px away, rotated 45°.
    const moved = toScreen(v, toWorld(IDENTITY, { x: 110, y: 100 }));
    close(moved, { x: 150 + 20 * Math.SQRT1_2, y: 120 + 20 * Math.SQRT1_2 });
  });

  it('composes with an existing view and clamps the scale', () => {
    const start = { scale: 4, rotation: 0.3, x: 10, y: 20 };
    const v = zoomView(start, { x: 0, y: 0 }, { x: 0, y: 0 }, 10, 0);
    expect(v.scale).toBe(MAX_SCALE);
  });

  it('canvasTransform matches toScreen', () => {
    const view = { scale: 1.5, rotation: -0.4, x: 30, y: 5 };
    const [a, b, c, d, e, f] = canvasTransform(view, 2);
    const w = { x: 3, y: 4 };
    const s = toScreen(view, w);
    close({ x: (a * w.x + c * w.y + e) / 2, y: (b * w.x + d * w.y + f) / 2 }, s);
  });
});
