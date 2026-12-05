import { borderPoint, contains, segmentDistance } from './geometry';
import type { Shape, ShapeKind, Vec } from './geometry';

export type ConnectorKind = 'line' | 'arrow' | 'double';

export interface Connector {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  /** `arrow` points at `to`; `double` has heads at both ends. */
  readonly kind: ConnectorKind;
}

/** Size of a new shape, screen pixels. */
export const DEFAULT_SIZE: Record<ShapeKind, { w: number; h: number }> = {
  rect: { w: 160, h: 100 },
  rounded: { w: 160, h: 100 },
  circle: { w: 120, h: 120 },
  ellipse: { w: 180, h: 110 },
};

/** How many undo steps are kept. */
export const HISTORY_LIMIT = 100;

interface Snapshot {
  readonly shapes: readonly Shape[];
  readonly connectors: readonly Connector[];
}

/**
 * The diagram: shapes (bottom to top), connectors between them, the selection, and undo/redo
 * history. Shapes and connectors are immutable objects; every change replaces them, so a
 * snapshot is two array copies.
 */
export class Diagram {
  #shapes: Shape[] = [];
  #connectors: Connector[] = [];
  #selected: string | undefined;
  #undo: Snapshot[] = [];
  #redo: Snapshot[] = [];
  /** State before the gesture being applied with `beginEdit`/`update`/`endEdit`. */
  #pending: Snapshot | undefined;
  #nextId = 1;
  /** Bumped on every change, for rendering. */
  version = 0;

  get shapes(): readonly Shape[] {
    return this.#shapes;
  }
  get connectors(): readonly Connector[] {
    return this.#connectors;
  }
  get selected(): Shape | undefined {
    return this.#selected === undefined ? undefined : this.shape(this.#selected);
  }
  get isEmpty(): boolean {
    return this.#shapes.length === 0;
  }
  get canUndo(): boolean {
    return this.#undo.length > 0;
  }
  get canRedo(): boolean {
    return this.#redo.length > 0;
  }
  /** Is a gesture edit (move, resize, rotate) in progress? */
  get editing(): boolean {
    return this.#pending !== undefined;
  }

  shape(id: string): Shape | undefined {
    return this.#shapes.find((s) => s.id === id);
  }

  /** The topmost shape under the point. */
  shapeAt(p: Vec): Shape | undefined {
    for (let i = this.#shapes.length - 1; i >= 0; i--) {
      const s = this.#shapes[i]!;
      if (contains(s, p)) return s;
    }
    return undefined;
  }

  /**
   * The topmost shape under the point or, failing that, the one within `tolerance` pixels of
   * it (sampled around the point), so a hand-aimed pinch just outside a border still hits.
   */
  shapeNear(p: Vec, tolerance = 24): Shape | undefined {
    const hit = this.shapeAt(p);
    if (hit || tolerance <= 0) return hit;
    for (const r of [tolerance / 2, tolerance]) {
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const s = this.shapeAt({ x: p.x + r * Math.cos(a), y: p.y + r * Math.sin(a) });
        if (s) return s;
      }
    }
    return undefined;
  }

  /** The topmost connector within `tolerance` pixels of the point. */
  connectorAt(p: Vec, tolerance = 8): Connector | undefined {
    for (let i = this.#connectors.length - 1; i >= 0; i--) {
      const c = this.#connectors[i]!;
      const ends = this.ends(c);
      if (ends && segmentDistance(p, ends[0], ends[1]) <= tolerance) return c;
    }
    return undefined;
  }

  /** A connector's end points, on the borders of its two shapes. */
  ends(c: Connector): [Vec, Vec] | undefined {
    const a = this.shape(c.from);
    const b = this.shape(c.to);
    if (!a || !b) return undefined;
    return [borderPoint(a, b), borderPoint(b, a)];
  }

  select(id: string | undefined): void {
    if (id === this.#selected) return;
    this.#selected = id === undefined || this.shape(id) ? id : undefined;
    this.version++;
  }

  /** Places a new shape of the default size centred on `at`, on top, and selects it. */
  add(kind: ShapeKind, at: Vec): Shape {
    this.#record();
    const { w, h } = DEFAULT_SIZE[kind];
    const shape: Shape = { id: `s${this.#nextId++}`, kind, x: at.x, y: at.y, w, h, angle: 0 };
    this.#shapes = [...this.#shapes, shape];
    this.#selected = shape.id;
    this.version++;
    return shape;
  }

  fill(id: string, color: string): boolean {
    const s = this.shape(id);
    if (!s || s.fill === color) return false;
    this.#record();
    this.#replace({ ...s, fill: color });
    return true;
  }

  /** Deletes a shape and every connector attached to it. */
  erase(id: string): boolean {
    if (!this.shape(id)) return false;
    this.#record();
    this.#shapes = this.#shapes.filter((s) => s.id !== id);
    this.#connectors = this.#connectors.filter((c) => c.from !== id && c.to !== id);
    if (this.#selected === id) this.#selected = undefined;
    this.version++;
    return true;
  }

  eraseConnector(id: string): boolean {
    if (!this.#connectors.some((c) => c.id === id)) return false;
    this.#record();
    this.#connectors = this.#connectors.filter((c) => c.id !== id);
    this.version++;
    return true;
  }

  /** Connects two different existing shapes; returns the connector, or undefined. */
  connect(from: string, to: string, kind: ConnectorKind): Connector | undefined {
    if (from === to || !this.shape(from) || !this.shape(to)) return undefined;
    this.#record();
    const c: Connector = { id: `c${this.#nextId++}`, from, to, kind };
    this.#connectors = [...this.#connectors, c];
    this.version++;
    return c;
  }

  /**
   * Starts a gesture edit: `update` changes shapes without history, and `endEdit` makes the
   * whole gesture one undo step (none if nothing changed). Returns false if one is running.
   */
  beginEdit(): boolean {
    if (this.#pending) return false;
    this.#pending = this.#snapshot();
    return true;
  }

  update(id: string, patch: Partial<Pick<Shape, 'x' | 'y' | 'w' | 'h' | 'angle'>>): void {
    const s = this.shape(id);
    if (!s) return;
    this.#replace({ ...s, ...patch });
  }

  /** Ends a gesture edit; returns true if it changed anything (and became an undo step). */
  endEdit(): boolean {
    const before = this.#pending;
    if (!before) return false;
    this.#pending = undefined;
    // Compare contents: a gesture that ended where it started is no step.
    if (JSON.stringify(before) === JSON.stringify(this.#snapshot())) return false;
    this.#push(this.#undo, before);
    this.#redo = [];
    return true;
  }

  undo(): boolean {
    this.endEdit();
    const prev = this.#undo.pop();
    if (!prev) return false;
    this.#push(this.#redo, this.#snapshot());
    this.#restore(prev);
    return true;
  }

  redo(): boolean {
    this.endEdit();
    const next = this.#redo.pop();
    if (!next) return false;
    this.#push(this.#undo, this.#snapshot());
    this.#restore(next);
    return true;
  }

  #snapshot(): Snapshot {
    return { shapes: this.#shapes, connectors: this.#connectors };
  }

  #restore(s: Snapshot): void {
    this.#shapes = [...s.shapes];
    this.#connectors = [...s.connectors];
    if (this.#selected !== undefined && !this.shape(this.#selected)) this.#selected = undefined;
    this.version++;
  }

  /** Saves the state before a one-shot change as an undo step, and forgets redo. */
  #record(): void {
    // A one-shot change during a gesture edit belongs to the gesture's step.
    if (this.#pending) return;
    this.#push(this.#undo, this.#snapshot());
    this.#redo = [];
  }

  #push(stack: Snapshot[], s: Snapshot): void {
    stack.push(s);
    if (stack.length > HISTORY_LIMIT) stack.shift();
  }

  #replace(shape: Shape): void {
    this.#shapes = this.#shapes.map((s) => (s.id === shape.id ? shape : s));
    this.version++;
  }
}
