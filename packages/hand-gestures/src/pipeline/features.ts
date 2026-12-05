import type { FingerName, Point3 } from '../geometry';
import {
  FINGERS,
  FINGER_CHAINS,
  LANDMARK,
  angleAt,
  centroid,
  direction2D,
  distance,
  midpoint,
  scale,
  sub,
} from '../geometry';
import type { FingerFeatures, Hand, HandFeatures, Landmarks, TwoHandFeatures } from '../types';

/**
 * When a finger counts as extended. These decide every pose, and through the poses the
 * pointer and two-finger gestures.
 */
export interface FingerOptions {
  /**
   * Index to pinky: a finger counts as extended while its curl (`0` straight .. `1` fully
   * curled) is below this. Higher accepts more bent fingers as extended. Default `0.4`.
   */
  readonly extendedCurl?: number;
  /**
   * Thumb: counts as extended while the total bend of its MCP and IP joints, in radians, is
   * below this. Higher accepts a more bent thumb. Default `1.0` (about 57°).
   */
  readonly thumbMaxBend?: number;
}

/** Default {@link FingerOptions}. */
export const DEFAULT_FINGER_OPTIONS: Required<FingerOptions> = {
  extendedCurl: 0.4,
  thumbMaxBend: 1.0,
};

const ZERO: Point3 = { x: 0, y: 0, z: 0 };

function at(landmarks: Landmarks, index: number): Point3 {
  const p = landmarks[index];
  if (!p) throw new RangeError(`missing landmark ${index}`);
  return p;
}

/** Hand size: wrist to middle-finger MCP, in the landmarks' units. Never 0. */
export function handScale(landmarks: Landmarks): number {
  return Math.max(
    distance(at(landmarks, LANDMARK.WRIST), at(landmarks, LANDMARK.MIDDLE_MCP)),
    1e-6,
  );
}

/** Center of the palm: average of the wrist and the four finger MCP joints. */
export function palmCenter(landmarks: Landmarks): Point3 {
  return centroid(
    [
      LANDMARK.WRIST,
      LANDMARK.INDEX_MCP,
      LANDMARK.MIDDLE_MCP,
      LANDMARK.RING_MCP,
      LANDMARK.PINKY_MCP,
    ].map((i) => at(landmarks, i)),
  );
}

type FingerState = Omit<FingerFeatures, 'tip' | 'tipVelocity'>;

function fingerState(
  landmarks: Landmarks,
  finger: FingerName,
  thresholds: Required<FingerOptions>,
): FingerState {
  const [a, b, c, tipIndex] = FINGER_CHAINS[finger];
  const p0 = at(landmarks, a);
  const p1 = at(landmarks, b);
  const p2 = at(landmarks, c);
  const tip = at(landmarks, tipIndex);
  const wrist = at(landmarks, LANDMARK.WRIST);

  if (finger === 'thumb') {
    // Bend at the thumb's MCP and IP joints.
    const bend = Math.PI - angleAt(p0, p1, p2) + (Math.PI - angleAt(p1, p2, tip));
    // Points away from the palm when the tip is farther from the pinky MCP than the IP
    // joint is. A ratio, so independent of hand size and camera distance.
    const pinkyMcp = at(landmarks, LANDMARK.PINKY_MCP);
    const reach = distance(tip, pinkyMcp) / Math.max(distance(p2, pinkyMcp), 1e-6);
    const curl = Math.min(1, Math.max(0, bend / (Math.PI / 2)));
    return { extended: bend < thresholds.thumbMaxBend && reach > 1, curl, bend, reach };
  }

  // Bend at MCP (relative to the wrist), PIP and DIP. Straight: ~0; fist: ~π or more.
  const bend =
    Math.PI -
    angleAt(wrist, p0, p1) +
    (Math.PI - angleAt(p0, p1, p2)) +
    (Math.PI - angleAt(p1, p2, tip));
  const curl = Math.min(1, Math.max(0, bend / Math.PI));
  // A finger pointing at the camera looks short but straight; also require the tip to be
  // farther from the wrist than the PIP joint.
  const reach = distance(wrist, tip) / Math.max(distance(wrist, p1), 1e-6);
  return { extended: curl < thresholds.extendedCurl && reach > 1, curl, bend, reach };
}

/** Previous observation of a hand, for velocities. */
export interface MotionHistory {
  readonly timestamp: number;
  readonly palmCenter: Point3;
  readonly tips: Readonly<Record<FingerName, Point3>>;
}

function velocity(current: Point3, previous: Point3 | undefined, dtSeconds: number): Point3 {
  if (!previous || dtSeconds <= 0) return ZERO;
  return scale(sub(current, previous), 1 / dtSeconds);
}

/**
 * Computes {@link HandFeatures} from (smoothed, library-coordinate) landmarks. Velocities are
 * in normalized units per second and are zero without history.
 */
export function computeHandFeatures(
  landmarks: Landmarks,
  timestamp: number,
  history?: MotionHistory,
  fingerOptions: FingerOptions = {},
): HandFeatures {
  const thresholds = { ...DEFAULT_FINGER_OPTIONS, ...fingerOptions };
  const size = handScale(landmarks);
  const palm = palmCenter(landmarks);
  const dt = history ? (timestamp - history.timestamp) / 1000 : 0;

  const fingers = {} as Record<FingerName, FingerFeatures>;
  for (const finger of FINGERS) {
    const tip = at(landmarks, FINGER_CHAINS[finger][3]);
    fingers[finger] = {
      ...fingerState(landmarks, finger, thresholds),
      tip,
      tipVelocity: velocity(tip, history?.tips[finger], dt),
    };
  }

  return {
    handScale: size,
    palmCenter: palm,
    palmVelocity: velocity(palm, history?.palmCenter, dt),
    pinchDistance:
      distance(at(landmarks, LANDMARK.THUMB_TIP), at(landmarks, LANDMARK.INDEX_TIP)) / size,
    fingers,
  };
}

/** Builds the history entry for the next {@link computeHandFeatures} call. */
export function motionHistory(features: HandFeatures, timestamp: number): MotionHistory {
  const tips = {} as Record<FingerName, Point3>;
  for (const finger of FINGERS) tips[finger] = features.fingers[finger].tip;
  return { timestamp, palmCenter: features.palmCenter, tips };
}

/**
 * Features relating two hands, ordered left to right on screen. Distances are in normalized
 * units; `angle` is the direction from the first to the second palm, in radians.
 */
export function computeTwoHandFeatures(a: Hand, b: Hand): TwoHandFeatures | undefined {
  if (!a.features || !b.features) return undefined;
  const [first, second] = a.features.palmCenter.x <= b.features.palmCenter.x ? [a, b] : [b, a];
  const p = first.features!.palmCenter;
  const q = second.features!.palmCenter;
  return {
    handIds: [first.id, second.id],
    distance: distance(p, q),
    angle: direction2D(p, q),
    midpoint: midpoint(p, q),
  };
}
