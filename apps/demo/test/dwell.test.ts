import { describe, expect, it } from 'vitest';
import { Dwell, HoldTimer } from '../src/draw/dwell';

describe('Dwell', () => {
  it('activates once after the dwell time, again only after leaving', () => {
    const d = new Dwell<string>(500);
    expect(d.update('undo', 0)).toBeUndefined();
    expect(d.progress(250)).toBeCloseTo(0.5);
    expect(d.update('undo', 499)).toBeUndefined();
    expect(d.update('undo', 500)).toBe('undo');
    expect(d.update('undo', 900)).toBeUndefined();
    d.update(undefined, 950);
    d.update('undo', 1000);
    expect(d.update('undo', 1500)).toBe('undo');
  });

  it('moving to another target restarts the wait', () => {
    const d = new Dwell<string>(500);
    d.update('a', 0);
    d.update('b', 400);
    expect(d.update('b', 800)).toBeUndefined();
    expect(d.update('b', 900)).toBe('b');
  });
});

describe('HoldTimer', () => {
  it('measures how long a condition holds', () => {
    const h = new HoldTimer();
    expect(h.update(false, 0)).toBeUndefined();
    expect(h.update(true, 100)).toBe(0);
    expect(h.update(true, 1100)).toBe(1000);
    expect(h.update(false, 1200)).toBeUndefined();
    expect(h.update(true, 1300)).toBe(0);
  });
});
