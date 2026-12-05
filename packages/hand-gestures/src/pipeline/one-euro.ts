/**
 * One Euro filter (Casiez, Roussel and Vogel, CHI 2012): a low-pass filter whose cutoff rises
 * with speed, so slow movements are smoothed strongly and fast ones with little lag.
 * See ADR-0005.
 */

/** Tuning for the One Euro filter. */
export interface SmoothingOptions {
  /** Cutoff frequency in Hz at rest. Lower means smoother but laggier. Default `1.5`. */
  readonly minCutoff?: number;
  /** How fast the cutoff rises with speed. Higher means less lag on fast moves. Default `10`. */
  readonly beta?: number;
  /** Advanced: cutoff in Hz for the speed estimate. Default `1`. */
  readonly derivativeCutoff?: number;
}

/** Defaults tuned for normalized image coordinates (`0`..`1`) at 30 fps. */
export const DEFAULT_SMOOTHING: Required<SmoothingOptions> = {
  minCutoff: 1.5,
  beta: 10,
  derivativeCutoff: 1,
};

function alpha(cutoffHz: number, dtSeconds: number): number {
  const tau = 1 / (2 * Math.PI * cutoffHz);
  return 1 / (1 + tau / dtSeconds);
}

/** One Euro filter for a single scalar signal. */
export class OneEuroFilter {
  readonly #minCutoff: number;
  readonly #beta: number;
  readonly #dCutoff: number;
  #x: number | undefined;
  #dx = 0;
  #t: number | undefined;

  constructor(options: SmoothingOptions = {}) {
    this.#minCutoff = options.minCutoff ?? DEFAULT_SMOOTHING.minCutoff;
    this.#beta = options.beta ?? DEFAULT_SMOOTHING.beta;
    this.#dCutoff = options.derivativeCutoff ?? DEFAULT_SMOOTHING.derivativeCutoff;
  }

  /** Filters `value` observed at `timestampMs`. Timestamps must not go backwards. */
  filter(value: number, timestampMs: number): number {
    if (this.#x === undefined || this.#t === undefined) {
      this.#x = value;
      this.#t = timestampMs;
      return value;
    }
    const dt = (timestampMs - this.#t) / 1000;
    if (dt <= 0) return this.#x;
    const rawDx = (value - this.#x) / dt;
    this.#dx += alpha(this.#dCutoff, dt) * (rawDx - this.#dx);
    const cutoff = this.#minCutoff + this.#beta * Math.abs(this.#dx);
    this.#x += alpha(cutoff, dt) * (value - this.#x);
    this.#t = timestampMs;
    return this.#x;
  }

  /** Forgets history; the next value passes through unchanged. */
  reset(): void {
    this.#x = undefined;
    this.#t = undefined;
    this.#dx = 0;
  }
}
