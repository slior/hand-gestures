import { FINGERS, FINGER_CHAINS, LANDMARK, LANDMARK_COUNT } from '../../src/geometry';
import type { FingerName } from '../../src/geometry';
import type { Handedness, Landmark, RawHand } from '../../src/types';

export interface SyntheticHandOptions {
  handedness?: Handedness;
  /** Wrist position in normalized image coordinates. */
  wrist?: { x: number; y: number };
  /** Wrist to middle-finger MCP distance, normalized units. */
  size?: number;
  /** Fingers to curl toward the palm; the rest point straight up. */
  curled?: readonly FingerName[];
  score?: number;
}

/**
 * Builds a plausible upright hand: palm facing the camera, fingers pointing up (-y).
 * Good enough for geometry and pipeline tests; real recordings cover realism.
 */
export function syntheticHand(options: SyntheticHandOptions = {}): RawHand {
  const {
    handedness = 'right',
    wrist = { x: 0.5, y: 0.8 },
    size = 0.15,
    curled = [],
    score = 0.95,
  } = options;
  const side = handedness === 'right' ? -1 : 1; // thumb side in image x
  const points: Landmark[] = Array.from({ length: LANDMARK_COUNT }, () => ({ x: 0, y: 0, z: 0 }));
  points[LANDMARK.WRIST] = { x: wrist.x, y: wrist.y, z: 0 };

  const baseX: Record<FingerName, number> = {
    thumb: 0.45 * side,
    index: 0.3 * side,
    middle: 0,
    ring: -0.25 * side,
    pinky: -0.48 * side,
  };
  const baseY: Record<FingerName, number> = {
    thumb: -0.35,
    index: -0.95,
    middle: -1,
    ring: -0.92,
    pinky: -0.8,
  };
  const segment: Record<FingerName, number> = {
    thumb: 0.3,
    index: 0.32,
    middle: 0.35,
    ring: 0.32,
    pinky: 0.26,
  };

  for (const finger of FINGERS) {
    const chain = FINGER_CHAINS[finger];
    let x = wrist.x + baseX[finger] * size;
    let y = wrist.y + baseY[finger] * size;
    const isCurled = curled.includes(finger);
    for (const [k, index] of chain.entries()) {
      points[index] = { x, y, z: isCurled ? -0.1 * k * size : 0 };
      const len = segment[finger] * size;
      if (finger === 'thumb') {
        // Thumb points outward and up; when curled it crosses toward the palm.
        x += (isCurled ? -side : side) * len * 0.7;
        y -= len * 0.7;
      } else if (isCurled && k >= 1) {
        // Fold down toward the palm after the PIP joint.
        y += len * 0.9;
        x -= side * len * 0.05;
      } else {
        y -= len;
      }
    }
  }
  return { landmarks: points, handedness, score };
}
