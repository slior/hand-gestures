/** A point of a stroke in world (document) coordinates, with the stroke width there. */
export interface InkPoint {
  readonly x: number;
  readonly y: number;
  readonly w: number;
}

/** A finished or growing stroke. Finished strokes are never mutated. */
export interface Stroke {
  readonly color: string;
  readonly points: readonly InkPoint[];
}

const MAX_UNDO = 100;

/**
 * The drawing document: strokes plus an undo history. Pure data, no DOM, so it is unit tested.
 * Several strokes can grow at once (one per drawing hand), keyed by any string.
 */
export class Drawing {
  #strokes: Stroke[] = [];
  #history: Stroke[][] = [];
  readonly #active = new Map<string, { color: string; points: InkPoint[] }>();
  /** Erase gestures in progress, by key, and whether each has erased anything yet. */
  readonly #erasers = new Map<string, boolean>();
  /** Increments on every change, so views know when to redraw. */
  version = 0;

  /** Finished strokes, oldest first. */
  get strokes(): readonly Stroke[] {
    return this.#strokes;
  }

  /** Strokes being drawn right now. */
  get activeStrokes(): readonly Stroke[] {
    return [...this.#active.values()];
  }

  get isEmpty(): boolean {
    return this.#strokes.length === 0 && this.#active.size === 0;
  }

  get canUndo(): boolean {
    return this.#history.length > 0;
  }

  #snapshot(): void {
    this.#history.push(this.#strokes);
    if (this.#history.length > MAX_UNDO) this.#history.shift();
  }

  #changed(): void {
    this.version++;
  }

  /** Starts a stroke for `key` (e.g. a hand id), ending any stroke it had. */
  begin(key: string, color: string, point: InkPoint): void {
    this.end(key);
    this.#active.set(key, { color, points: [point] });
    this.#changed();
  }

  /** Adds a point to `key`'s stroke if it is at least `minDistance` from the last one. */
  extend(key: string, point: InkPoint, minDistance = 0): void {
    const stroke = this.#active.get(key);
    if (!stroke) return;
    const last = stroke.points[stroke.points.length - 1];
    if (last && Math.hypot(point.x - last.x, point.y - last.y) < minDistance) return;
    stroke.points.push(point);
    this.#changed();
  }

  /** Drops `key`'s stroke without keeping it (e.g. the pinch turned into a zoom). */
  cancel(key: string): void {
    if (this.#active.delete(key)) this.#changed();
  }

  /** Finishes `key`'s stroke; it becomes one undo step. */
  end(key: string): void {
    const stroke = this.#active.get(key);
    if (!stroke) return;
    this.#active.delete(key);
    this.#snapshot();
    this.#strokes = [...this.#strokes, { color: stroke.color, points: stroke.points }];
    this.#changed();
  }

  /** Starts an erase gesture for `key`; everything it erases is one undo step. */
  beginErase(key: string): void {
    this.#erasers.set(key, false);
  }

  /**
   * Removes stroke points within `radius` of `center`, splitting strokes where the eraser
   * crosses them. Returns `true` if anything changed.
   */
  erase(key: string, center: { x: number; y: number }, radius: number): boolean {
    let changed = false;
    const next: Stroke[] = [];
    for (const stroke of this.#strokes) {
      const runs = splitOutside(stroke.points, center, radius);
      if (runs.length === 1 && runs[0]?.length === stroke.points.length) {
        next.push(stroke);
        continue;
      }
      changed = true;
      for (const points of runs) next.push({ color: stroke.color, points });
    }
    if (!changed) return false;
    // One snapshot per erase gesture; erasing outside a gesture snapshots every time.
    if (this.#erasers.get(key) !== true) this.#snapshot();
    if (this.#erasers.has(key)) this.#erasers.set(key, true);
    this.#strokes = next;
    this.#changed();
    return true;
  }

  /** Ends `key`'s erase gesture started by {@link beginErase}. */
  endErase(key: string): void {
    this.#erasers.delete(key);
  }

  /** Removes everything (one undo step). Strokes being drawn are dropped. */
  clear(): void {
    if (this.isEmpty) return;
    this.#active.clear();
    this.#snapshot();
    this.#strokes = [];
    this.#changed();
  }

  /** Reverts the last stroke, erase or clear. Returns `false` when there is nothing to undo. */
  undo(): boolean {
    const previous = this.#history.pop();
    if (!previous) return false;
    this.#strokes = previous;
    // Erasing after an undo starts a new undo step.
    for (const key of this.#erasers.keys()) this.#erasers.set(key, false);
    this.#changed();
    return true;
  }
}

/** Splits `points` into runs that stay outside the circle. */
export function splitOutside(
  points: readonly InkPoint[],
  center: { x: number; y: number },
  radius: number,
): InkPoint[][] {
  const runs: InkPoint[][] = [];
  let run: InkPoint[] = [];
  for (const p of points) {
    if (Math.hypot(p.x - center.x, p.y - center.y) <= radius) {
      if (run.length > 0) runs.push(run);
      run = [];
    } else {
      run.push(p);
    }
  }
  if (run.length > 0) runs.push(run);
  return runs;
}
