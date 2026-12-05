import { describe, expect, it } from 'vitest';
import { DEFAULT_SIZE, Diagram, HISTORY_LIMIT } from '../src/shaper/model';

const at = (x: number, y = 0) => ({ x, y });

function twoShapes() {
  const d = new Diagram();
  const a = d.add('rect', at(0));
  const b = d.add('circle', at(400));
  return { d, a, b };
}

describe('Diagram shapes', () => {
  it('adds shapes of the default size, on top, and selects the new one', () => {
    const d = new Diagram();
    const a = d.add('rect', at(0));
    const b = d.add('ellipse', at(10));
    expect(a).toMatchObject({ kind: 'rect', ...DEFAULT_SIZE.rect, angle: 0 });
    expect(d.selected?.id).toBe(b.id);
    expect(d.shapeAt(at(5))?.id).toBe(b.id); // topmost
    expect(d.shapeAt(at(1000))).toBeUndefined();
  });

  it('fills, and erasing a shape removes its connectors', () => {
    const { d, a, b } = twoShapes();
    const c = d.add('rect', at(800));
    d.connect(a.id, b.id, 'arrow');
    d.connect(b.id, c.id, 'line');
    expect(d.fill(a.id, 'lightblue')).toBe(true);
    expect(d.shape(a.id)?.fill).toBe('lightblue');
    d.erase(b.id);
    expect(d.shapes.map((s) => s.id)).toEqual([a.id, c.id]);
    expect(d.connectors).toHaveLength(0);
    expect(d.selected?.id).toBe(c.id); // still selected: only b was erased
  });

  it('connects only two different shapes, and finds connectors by distance', () => {
    const { d, a, b } = twoShapes();
    expect(d.connect(a.id, a.id, 'line')).toBeUndefined();
    expect(d.connect(a.id, 'nope', 'line')).toBeUndefined();
    const c = d.connect(a.id, b.id, 'double')!;
    // a's right border is x=80, the circle's left border x=340.
    expect(d.ends(c)).toEqual([at(80), at(340)]);
    expect(d.connectorAt(at(200, 5))?.id).toBe(c.id);
    expect(d.connectorAt(at(200, 20))).toBeUndefined();
    expect(d.eraseConnector(c.id)).toBe(true);
    expect(d.connectors).toHaveLength(0);
  });
});

describe('Diagram.shapeNear', () => {
  it('hits a shape just outside its border, but not far away', () => {
    const d = new Diagram();
    const a = d.add('rect', at(0)); // 160 x 100: right border at x = 80
    expect(d.shapeNear(at(95))?.id).toBe(a.id);
    expect(d.shapeNear(at(95), 0)).toBeUndefined();
    expect(d.shapeNear(at(120))).toBeUndefined();
  });
});

describe('Diagram undo and redo', () => {
  it('undoes and redoes each action, and a new action clears redo', () => {
    const { d, a, b } = twoShapes();
    d.connect(a.id, b.id, 'line');
    d.fill(a.id, 'red');
    d.erase(a.id);
    expect(d.shapes).toHaveLength(1);
    d.undo(); // erase
    expect(d.shapes).toHaveLength(2);
    expect(d.connectors).toHaveLength(1);
    d.undo(); // fill
    expect(d.shape(a.id)?.fill).toBeUndefined();
    d.redo();
    expect(d.shape(a.id)?.fill).toBe('red');
    expect(d.canRedo).toBe(true);
    d.add('rect', at(-500));
    expect(d.canRedo).toBe(false);
    expect(d.redo()).toBe(false);
  });

  it('makes a whole gesture edit one step, and none if nothing changed', () => {
    const { d, a } = twoShapes();
    const steps = () => {
      let n = 0;
      while (d.undo()) n++;
      return n;
    };
    d.beginEdit();
    expect(d.beginEdit()).toBe(false);
    d.update(a.id, { x: 10 });
    d.update(a.id, { x: 20, angle: 1 });
    d.endEdit();
    d.beginEdit();
    d.update(a.id, { x: 25 });
    d.update(a.id, { x: 20 });
    d.endEdit();
    expect(d.shape(a.id)).toMatchObject({ x: 20, angle: 1 });
    d.undo();
    expect(d.shape(a.id)).toMatchObject({ x: 0, angle: 0 });
    d.redo();
    expect(steps()).toBe(3); // two adds and the one move
  });

  it('undo during a gesture ends the gesture first', () => {
    const { d, a } = twoShapes();
    d.beginEdit();
    d.update(a.id, { x: 50 });
    expect(d.undo()).toBe(true);
    expect(d.editing).toBe(false);
    expect(d.shape(a.id)?.x).toBe(0);
  });

  it('deselects a shape that undo removes', () => {
    const d = new Diagram();
    d.add('rect', at(0));
    d.undo();
    expect(d.selected).toBeUndefined();
    expect(d.isEmpty).toBe(true);
  });

  it(`keeps the last ${HISTORY_LIMIT} steps`, () => {
    const d = new Diagram();
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) d.add('rect', at(i));
    let n = 0;
    while (d.undo()) n++;
    expect(n).toBe(HISTORY_LIMIT);
    expect(d.shapes).toHaveLength(5);
  });
});
