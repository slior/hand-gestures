/**
 * Two-threshold switch for a value where low means active (e.g. pinch distance).
 * Turns on after the value stays below `enter` for `minDurationMs`, and off once it rises
 * above `exit`. Values between the thresholds keep the current state, so noise near a
 * threshold cannot make it flicker (ADR-0005).
 */
export class LowHysteresis {
  #enter: number;
  #exit: number;
  #minDurationMs: number;
  #active = false;
  #belowSince: number | undefined;

  constructor(enter: number, exit: number, minDurationMs = 0) {
    if (!(enter <= exit)) throw new RangeError('enter must be <= exit');
    this.#enter = enter;
    this.#exit = exit;
    this.#minDurationMs = minDurationMs;
  }

  /** Changes the thresholds; the current state is kept until the next `update()`. */
  configure(enter: number, exit: number, minDurationMs = 0): void {
    if (!(enter <= exit)) throw new RangeError('enter must be <= exit');
    this.#enter = enter;
    this.#exit = exit;
    this.#minDurationMs = minDurationMs;
  }

  get active(): boolean {
    return this.#active;
  }

  /** Feeds one value; returns the new state. */
  update(value: number, timestamp: number): boolean {
    if (this.#active) {
      if (value > this.#exit) {
        this.#active = false;
        this.#belowSince = undefined;
      }
    } else if (value < this.#enter) {
      this.#belowSince ??= timestamp;
      if (timestamp - this.#belowSince >= this.#minDurationMs) this.#active = true;
    } else {
      this.#belowSince = undefined;
    }
    return this.#active;
  }

  reset(): void {
    this.#active = false;
    this.#belowSince = undefined;
  }
}
