import { describe, expect, it } from 'vitest';
import { OneEuroFilter } from '../src/pipeline/one-euro';

/** Deterministic pseudo-random noise in [-1, 1]. */
function noise(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return (s / 4294967296) * 2 - 1;
  };
}

const variance = (xs: number[]) => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length;
};

describe('OneEuroFilter', () => {
  it('passes the first value through and holds a constant signal', () => {
    const f = new OneEuroFilter();
    expect(f.filter(0.5, 0)).toBe(0.5);
    for (let t = 33; t < 1000; t += 33) expect(f.filter(0.5, t)).toBeCloseTo(0.5, 10);
  });

  it('reduces jitter on a still hand', () => {
    const rand = noise(42);
    const f = new OneEuroFilter();
    const raw: number[] = [];
    const out: number[] = [];
    for (let i = 0; i < 300; i++) {
      const v = 0.5 + rand() * 0.005;
      raw.push(v);
      out.push(f.filter(v, i * 33));
    }
    expect(variance(out.slice(30))).toBeLessThan(variance(raw.slice(30)) / 4);
  });

  it('follows fast movement with little lag when beta is high', () => {
    const lagAfterStep = (beta: number) => {
      const f = new OneEuroFilter({ beta, minCutoff: 1 });
      for (let i = 0; i < 30; i++) f.filter(0, i * 33);
      let y = 0;
      for (let i = 30; i < 33; i++) y = f.filter(0.3, i * 33); // 3 frames after a jump
      return 0.3 - y;
    };
    expect(lagAfterStep(10)).toBeLessThan(lagAfterStep(0));
    expect(lagAfterStep(10)).toBeLessThan(0.05);
  });

  it('ignores non-increasing timestamps and can reset', () => {
    const f = new OneEuroFilter();
    f.filter(1, 0);
    const y = f.filter(2, 33);
    expect(f.filter(100, 33)).toBe(y);
    f.reset();
    expect(f.filter(7, 10)).toBe(7);
  });
});
