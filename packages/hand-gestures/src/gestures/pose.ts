import { LANDMARK } from '../geometry';
import type { HandFeatures, Landmarks } from '../types';
import type { Pose } from './types';

/**
 * Classifies a hand's shape from its features. `pinching` comes from the pinch hysteresis
 * so the `pinch` pose and the pinch gesture always agree.
 */
export function classifyPose(
  features: HandFeatures,
  landmarks: Landmarks,
  pinching: boolean,
): Pose {
  if (pinching) return 'pinch';
  const { thumb, index, middle, ring, pinky } = features.fingers;
  const fingers = [index.extended, middle.extended, ring.extended, pinky.extended];
  const count = fingers.filter(Boolean).length;

  if (count === 4) return 'open';
  if (count === 0) {
    if (!thumb.extended) return 'fist';
    // Thumbs-up: thumb extended and pointing up (image y grows downward).
    const tip = landmarks[LANDMARK.THUMB_TIP];
    const mcp = landmarks[LANDMARK.THUMB_MCP];
    if (tip && mcp && mcp.y - tip.y > 0.5 * features.handScale) return 'thumbs-up';
    return 'unknown';
  }
  if (index.extended && !middle.extended && !ring.extended && !pinky.extended) return 'point';
  if (index.extended && middle.extended && !ring.extended && !pinky.extended) {
    return 'two-finger';
  }
  return 'unknown';
}

/** Debounces pose changes: a new pose must hold for `stableMs` before it is reported. */
export class PoseStabilizer {
  #stableMs: number;
  #stable: Pose | undefined;
  #candidate: Pose | undefined;
  #since = 0;

  constructor(stableMs: number) {
    this.#stableMs = stableMs;
  }

  /** How long (ms) a new pose must hold. */
  set stableMs(value: number) {
    this.#stableMs = value;
  }

  get pose(): Pose | undefined {
    return this.#stable;
  }

  /** Feeds the raw pose; returns `{ pose, previous }` when the stable pose changes. */
  update(raw: Pose, timestamp: number): { pose: Pose; previous: Pose | undefined } | undefined {
    if (raw === this.#stable) {
      this.#candidate = undefined;
      return undefined;
    }
    if (raw !== this.#candidate) {
      this.#candidate = raw;
      this.#since = timestamp;
    }
    // The first pose of a new hand is reported right away.
    if (this.#stable === undefined || timestamp - this.#since >= this.#stableMs) {
      const previous = this.#stable;
      this.#stable = raw;
      this.#candidate = undefined;
      return { pose: raw, previous };
    }
    return undefined;
  }
}
