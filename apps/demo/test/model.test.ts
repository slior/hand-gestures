import { describe, expect, it } from 'vitest';
import { Drawing, splitOutside } from '../src/draw/model';

const p = (x: number, y = 0, w = 2) => ({ x, y, w });

describe('Drawing strokes and undo', () => {
  it('builds strokes per key, skipping points closer than minDistance', () => {
    const d = new Drawing();
    d.begin('a', 'red', p(0));
    d.extend('a', p(0.5), 1); // too close
    d.extend('a', p(2), 1);
    d.begin('b', 'blue', p(10));
    expect(d.activeStrokes).toHaveLength(2);
    d.end('a');
    d.end('b');
    expect(d.strokes.map((s) => [s.color, s.points.length])).toEqual([
      ['red', 2],
      ['blue', 1],
    ]);
    expect(d.activeStrokes).toHaveLength(0);
  });

  it('undo reverts strokes, erases and clears one step at a time', () => {
    const d = new Drawing();
    d.begin('a', 'red', p(0));
    d.end('a');
    d.begin('a', 'red', p(10));
    d.end('a');
    d.clear();
    expect(d.isEmpty).toBe(true);
    expect(d.undo()).toBe(true);
    expect(d.strokes).toHaveLength(2);
    expect(d.undo()).toBe(true);
    expect(d.strokes).toHaveLength(1);
    expect(d.undo()).toBe(true);
    expect(d.undo()).toBe(false);
    expect(d.canUndo).toBe(false);
  });

  it('version changes on every edit', () => {
    const d = new Drawing();
    const v = d.version;
    d.begin('a', 'red', p(0));
    expect(d.version).toBeGreaterThan(v);
  });
});

describe('erasing', () => {
  it('splits a stroke where the eraser crosses it', () => {
    const runs = splitOutside([p(0), p(1), p(2), p(3), p(4)], { x: 2, y: 0 }, 0.5);
    expect(runs.map((r) => r.map((q) => q.x))).toEqual([
      [0, 1],
      [3, 4],
    ]);
  });

  it('one erase gesture is one undo step; untouched strokes are kept as is', () => {
    const d = new Drawing();
    d.begin('a', 'red', p(0));
    for (const x of [1, 2, 3, 4]) d.extend('a', p(x));
    d.end('a');
    d.begin('a', 'blue', p(0, 100));
    d.end('a');
    const blue = d.strokes[1];

    d.beginErase('h');
    expect(d.erase('h', { x: 2, y: 0 }, 0.5)).toBe(true);
    expect(d.erase('h', { x: 4, y: 0 }, 0.5)).toBe(true);
    expect(d.erase('h', { x: 50, y: 50 }, 0.5)).toBe(false);
    d.endErase('h');

    expect(d.strokes.map((s) => s.points.map((q) => q.x))).toEqual([[0, 1], [3], [0]]);
    expect(d.strokes).toContain(blue);
    d.undo();
    expect(d.strokes[0]?.points).toHaveLength(5);
  });

  it('erasing a whole stroke removes it', () => {
    const d = new Drawing();
    d.begin('a', 'red', p(0));
    d.end('a');
    d.beginErase('h');
    d.erase('h', { x: 0, y: 0 }, 1);
    d.endErase('h');
    expect(d.isEmpty).toBe(true);
  });

  it('two hands erase independently; one ending does not split the other into many steps', () => {
    const d = new Drawing();
    d.begin('a', 'red', p(0));
    for (const x of [1, 2, 3, 4, 5, 6]) d.extend('a', p(x));
    d.end('a');
    d.beginErase('h1');
    d.beginErase('h2');
    d.erase('h1', { x: 1, y: 0 }, 0.4);
    d.endErase('h1');
    d.erase('h2', { x: 3, y: 0 }, 0.4);
    d.erase('h2', { x: 5, y: 0 }, 0.4);
    d.endErase('h2');
    d.undo(); // h2's erasing, one step
    expect(d.strokes.map((s) => s.points.map((q) => q.x))).toEqual([[0], [2, 3, 4, 5, 6]]);
  });

  it('erasing after an undo is a new undo step', () => {
    const d = new Drawing();
    d.begin('a', 'red', p(0));
    for (const x of [1, 2, 3, 4]) d.extend('a', p(x));
    d.end('a');
    d.beginErase('h');
    d.erase('h', { x: 1, y: 0 }, 0.4);
    d.undo();
    d.erase('h', { x: 3, y: 0 }, 0.4);
    d.undo();
    expect(d.strokes[0]?.points).toHaveLength(5);
  });

  it('cancel drops a stroke in progress without an undo step', () => {
    const d = new Drawing();
    d.begin('a', 'red', p(0));
    d.cancel('a');
    expect(d.isEmpty).toBe(true);
    expect(d.canUndo).toBe(false);
  });
});
