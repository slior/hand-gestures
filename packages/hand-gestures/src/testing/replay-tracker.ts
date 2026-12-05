import { HandlerError } from '../errors';
import { LANDMARK_COUNT } from '../geometry';
import type { Handedness, HandTracker, Landmark, RawHand, TrackerInput } from '../types';

/**
 * A recorded sequence of tracker output, as JSON. Recorded from the demo playground and stored
 * in `packages/hand-gestures/test/fixtures` (ADR-0009).
 */
export interface LandmarkFixture {
  /** Format version. */
  readonly version: 1;
  /** What the recording shows, e.g. "right hand pinches twice". */
  readonly description?: string;
  /** Frames in recording order; timestamps in milliseconds, strictly increasing. */
  readonly frames: readonly FixtureFrame[];
}

/** One recorded frame. */
export interface FixtureFrame {
  /** Frame time in milliseconds. */
  readonly timestamp: number;
  /** Hands the tracker reported in this frame. */
  readonly hands: readonly RawHand[];
}

/** Options for `createReplayTracker`. */
export interface ReplayTrackerOptions {
  /**
   * How `detect()` picks the frame to return:
   * - `'sequential'` (default): the next recorded frame on each call, ignoring timestamps.
   *   Deterministic; best for unit tests.
   * - `'timestamp'`: the latest recorded frame at or before the elapsed time since the first
   *   `detect()` call, measured with the input timestamps. Mimics a live camera at any rate.
   */
  readonly mode?: 'sequential' | 'timestamp';
  /** Start again from the beginning after the last frame. Default `false`. */
  readonly loop?: boolean;
}

/** A {@link HandTracker} that replays a {@link LandmarkFixture}. */
export interface ReplayTracker extends HandTracker {
  /** `true` once every frame has been returned (never `true` with `loop`). */
  readonly done: boolean;
  /** Index of the next frame `detect()` will return in sequential mode. */
  readonly position: number;
  /** Goes back to the first frame. */
  reset(): void;
}

/**
 * Creates a tracker that replays recorded frames instead of running a model, so the pipeline
 * and recognizers can be tested without a camera (ADR-0004, ADR-0009). After the last frame
 * (without `loop`) it returns no hands.
 */
export function createReplayTracker(
  fixture: LandmarkFixture,
  options: ReplayTrackerOptions = {},
): ReplayTracker {
  const frames = fixture.frames;
  const mode = options.mode ?? 'sequential';
  const loop = options.loop ?? false;
  const duration =
    frames.length > 0 ? frames[frames.length - 1]!.timestamp - frames[0]!.timestamp : 0;

  let position = 0;
  let startTime: number | undefined;
  let done = frames.length === 0;
  let initialized = false;

  function nextSequential(): readonly RawHand[] {
    if (position >= frames.length) {
      if (!loop || frames.length === 0) {
        done = true;
        return [];
      }
      position = 0;
    }
    const frame = frames[position++]!;
    if (!loop && position >= frames.length) done = true;
    return frame.hands;
  }

  function atTime(timestamp: number): readonly RawHand[] {
    if (frames.length === 0) return [];
    startTime ??= timestamp;
    let elapsed = timestamp - startTime;
    if (elapsed > duration) {
      if (!loop) {
        done = true;
        return [];
      }
      // A one-frame recording has zero duration; treat it as a single repeating frame.
      elapsed = duration === 0 ? 0 : elapsed % (duration + 1);
    }
    const target = frames[0]!.timestamp + elapsed;
    // Latest frame at or before target (frames are sorted by timestamp).
    let lo = 0;
    let hi = frames.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (frames[mid]!.timestamp <= target) lo = mid;
      else hi = mid - 1;
    }
    return frames[lo]!.hands;
  }

  return {
    name: 'replay',
    get done() {
      return done;
    },
    get position() {
      return position;
    },
    async init() {
      initialized = true;
    },
    detect(input: TrackerInput) {
      if (!initialized) {
        throw new HandlerError('invalid-state', 'ReplayTracker.detect() called before init()');
      }
      return mode === 'timestamp' ? atTime(input.timestamp) : nextSequential();
    },
    dispose() {
      initialized = false;
    },
    reset() {
      position = 0;
      startTime = undefined;
      done = frames.length === 0;
    },
  };
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function checkLandmarks(value: unknown, where: string): Landmark[] {
  if (!Array.isArray(value) || value.length !== LANDMARK_COUNT) {
    throw new TypeError(`${where}: expected ${LANDMARK_COUNT} landmarks`);
  }
  return value.map((p: unknown, i) => {
    const q = p as Record<string, unknown> | null;
    if (!q || !isFiniteNumber(q.x) || !isFiniteNumber(q.y)) {
      throw new TypeError(`${where}[${i}]: expected { x, y, z? } numbers`);
    }
    return { x: q.x, y: q.y, z: isFiniteNumber(q.z) ? q.z : 0 };
  });
}

/**
 * Validates parsed JSON as a {@link LandmarkFixture}. Throws a `TypeError` naming the first
 * problem. Missing `z` values default to `0`.
 */
export function parseFixture(json: unknown): LandmarkFixture {
  const data = json as Record<string, unknown> | null;
  if (!data || data.version !== 1) throw new TypeError('fixture: expected version 1');
  if (!Array.isArray(data.frames)) throw new TypeError('fixture: expected a frames array');
  let previous = -Infinity;
  const frames = data.frames.map((f: unknown, i): FixtureFrame => {
    const frame = f as Record<string, unknown> | null;
    const where = `fixture.frames[${i}]`;
    if (!frame || !isFiniteNumber(frame.timestamp)) {
      throw new TypeError(`${where}: expected a numeric timestamp`);
    }
    if (frame.timestamp <= previous) {
      throw new TypeError(`${where}: timestamps must strictly increase`);
    }
    previous = frame.timestamp;
    if (!Array.isArray(frame.hands)) throw new TypeError(`${where}: expected a hands array`);
    const hands = frame.hands.map((h: unknown, j): RawHand => {
      const hand = h as Record<string, unknown> | null;
      const at = `${where}.hands[${j}]`;
      if (!hand || (hand.handedness !== 'left' && hand.handedness !== 'right')) {
        throw new TypeError(`${at}: handedness must be "left" or "right"`);
      }
      const raw: RawHand = {
        landmarks: checkLandmarks(hand.landmarks, `${at}.landmarks`),
        handedness: hand.handedness as Handedness,
        score: isFiniteNumber(hand.score) ? hand.score : 1,
        ...(hand.worldLandmarks !== undefined && {
          worldLandmarks: checkLandmarks(hand.worldLandmarks, `${at}.worldLandmarks`),
        }),
      };
      return raw;
    });
    return { timestamp: frame.timestamp, hands };
  });
  return {
    version: 1,
    ...(typeof data.description === 'string' && { description: data.description }),
    frames,
  };
}
