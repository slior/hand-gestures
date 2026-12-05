/**
 * Hover-to-click for hand cursors: an element under the cursor for `dwellMs` is activated
 * once; it can be activated again after the cursor leaves it.
 */
export class Dwell<T> {
  readonly #dwellMs: number;
  #target: T | undefined;
  #since = 0;
  #fired = false;

  constructor(dwellMs: number) {
    this.#dwellMs = dwellMs;
  }

  /** The element being hovered, if any. */
  get target(): T | undefined {
    return this.#target;
  }

  /** Feeds the element under the cursor; returns it when it should be activated. */
  update(target: T | undefined, timestamp: number): T | undefined {
    if (target !== this.#target) {
      this.#target = target;
      this.#since = timestamp;
      this.#fired = false;
      return undefined;
    }
    if (target === undefined || this.#fired) return undefined;
    if (timestamp - this.#since >= this.#dwellMs) {
      this.#fired = true;
      return target;
    }
    return undefined;
  }

  /** `0`..`1` progress toward activation, for a progress ring. */
  progress(timestamp: number): number {
    if (this.#target === undefined || this.#fired) return 0;
    return Math.min(1, (timestamp - this.#since) / this.#dwellMs);
  }

  reset(): void {
    this.#target = undefined;
    this.#fired = false;
  }
}

/**
 * Tracks how long a condition has held, e.g. "an open palm for 1 s". `update` returns the
 * time held so far in ms, or `undefined` when the condition is false.
 */
export class HoldTimer {
  #since: number | undefined;

  update(holding: boolean, timestamp: number): number | undefined {
    if (!holding) {
      this.#since = undefined;
      return undefined;
    }
    this.#since ??= timestamp;
    return timestamp - this.#since;
  }

  reset(): void {
    this.#since = undefined;
  }
}
