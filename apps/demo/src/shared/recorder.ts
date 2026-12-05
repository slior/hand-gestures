import type { HandTracker, RawHand, TrackerInput } from 'hand-gestures';

/**
 * A recorded landmark sequence in the library's test fixture format (version 1), as read by
 * `parseFixture` in `packages/hand-gestures/src/testing` (ADR-0009).
 */
export interface LandmarkFixture {
  readonly version: 1;
  readonly description?: string;
  readonly frames: readonly { readonly timestamp: number; readonly hands: readonly RawHand[] }[];
}

/** A tracker wrapper that can record what the wrapped tracker reports. */
export interface RecordingTracker extends HandTracker {
  /** `true` while recording. */
  readonly recording: boolean;
  /** Frames recorded so far. */
  readonly frameCount: number;
  /** Starts a new recording, discarding the previous one. */
  start(): void;
  /** Stops recording and returns the fixture (timestamps start at 0). */
  stop(description?: string): LandmarkFixture;
}

const round = (n: number) => Math.round(n * 1e5) / 1e5;

/**
 * Wraps a tracker and records its raw output: exactly what a replay tracker feeds the
 * pipeline in tests, so fixtures exercise normalization, smoothing and recognizers.
 */
export function createRecordingTracker(inner: HandTracker): RecordingTracker {
  let frames: { timestamp: number; hands: readonly RawHand[] }[] = [];
  let recording = false;
  let firstTimestamp: number | undefined;

  function keep(input: TrackerInput, hands: readonly RawHand[]): void {
    if (!recording) return;
    firstTimestamp ??= input.timestamp;
    frames.push({
      timestamp: Math.round(input.timestamp - firstTimestamp),
      // Five decimals keep fixtures small and are far below tracker noise.
      hands: hands.map((h) => ({
        ...h,
        score: round(h.score),
        landmarks: h.landmarks.map((p) => ({ x: round(p.x), y: round(p.y), z: round(p.z) })),
        ...(h.worldLandmarks && {
          worldLandmarks: h.worldLandmarks.map((p) => ({
            x: round(p.x),
            y: round(p.y),
            z: round(p.z),
          })),
        }),
      })),
    });
  }

  return {
    get name() {
      return inner.name;
    },
    init: () => inner.init(),
    dispose: () => inner.dispose(),
    detect(input) {
      const result = inner.detect(input);
      if (result instanceof Promise) {
        return result.then((hands) => {
          keep(input, hands);
          return hands;
        });
      }
      keep(input, result);
      return result;
    },
    get recording() {
      return recording;
    },
    get frameCount() {
      return frames.length;
    },
    start() {
      frames = [];
      firstTimestamp = undefined;
      recording = true;
    },
    stop(description) {
      recording = false;
      return { version: 1, ...(description && { description }), frames };
    },
  };
}
