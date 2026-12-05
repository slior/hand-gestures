import { FINGER_CHAINS, LANDMARK } from '../../src/geometry';
import { computeHandFeatures } from '../../src/pipeline/features';
import type { Hand, Landmark, RawHand } from '../../src/types';
import type { SyntheticHandOptions } from './synthetic-hand';
import { syntheticHand } from './synthetic-hand';

export interface GestureHandOptions extends SyntheticHandOptions {
  /**
   * Thumb-tip to index-tip distance in hand-scale units. Moves the thumb tip next to the
   * index tip (to the thumb side) to make a pinch of that tightness.
   */
  pinch?: number;
  /** Points the thumb straight up (for thumbs-up). */
  thumbUp?: boolean;
}

/** Raw synthetic hand, optionally pinching. */
export function gestureRaw(options: GestureHandOptions = {}): RawHand {
  const raw = syntheticHand(options);
  const landmarks = [...raw.landmarks];
  const size = options.size ?? 0.15;
  if (options.thumbUp) {
    const [cmc, ...rest] = FINGER_CHAINS.thumb;
    const base = landmarks[cmc] as Landmark;
    for (const [k, i] of rest.entries()) {
      landmarks[i] = { x: base.x, y: base.y - (k + 1) * 0.3 * size, z: 0 };
    }
  }
  if (options.pinch !== undefined) {
    const index = landmarks[LANDMARK.INDEX_TIP] as Landmark;
    const side = (options.handedness ?? 'right') === 'right' ? -1 : 1;
    landmarks[LANDMARK.THUMB_TIP] = { x: index.x + side * options.pinch * size, y: index.y, z: 0 };
  }
  return { ...raw, landmarks };
}

/** A processed {@link Hand} (with features, unsmoothed) for engine tests. */
export function gestureHand(id: string, timestamp: number, options: GestureHandOptions = {}): Hand {
  const raw = gestureRaw(options);
  return {
    id,
    handedness: raw.handedness,
    landmarks: raw.landmarks,
    score: raw.score,
    features: computeHandFeatures(raw.landmarks, timestamp),
  };
}
