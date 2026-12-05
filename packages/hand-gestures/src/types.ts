import type { FingerName, Point3 } from './geometry';
import type { HandlerError } from './errors';
import type { GestureEventMap } from './gestures/types';

/** Which hand: always the user's real hand, regardless of camera mirroring (ADR-0007). */
export type Handedness = 'left' | 'right';

/**
 * One hand landmark. For image landmarks `x` and `y` are normalized to `[0, 1]` (origin top
 * left, `y` down) and `z` is relative depth; for world landmarks all three are in meters.
 */
export type Landmark = Point3;

/** The 21 landmarks of one hand, indexed by {@link LANDMARK}. */
export type Landmarks = readonly Landmark[];

/**
 * A hand as reported by a {@link HandTracker}, before normalization, identity tracking and
 * smoothing. Coordinates are as the tracker sees the input image (not mirrored).
 */
export interface RawHand {
  /** 21 image landmarks. */
  readonly landmarks: Landmarks;
  /** 21 world landmarks in meters, hand-centered, if the tracker provides them. */
  readonly worldLandmarks?: Landmarks;
  /** The user's real hand, as the tracker reports it. */
  readonly handedness: Handedness;
  /** Detection confidence, `0`..`1`. */
  readonly score: number;
}

/** Per-finger state derived from landmarks. */
export interface FingerFeatures {
  /** `true` when the finger is extended (straight), `false` when curled. */
  readonly extended: boolean;
  /** How curled the finger is: `0` straight .. `1` fully curled. */
  readonly curl: number;
  /** Total bend of the finger's joints in radians: about `0` when straight. */
  readonly bend: number;
  /**
   * How far the tip reaches out, as a ratio. Fingers: wrist-to-tip over wrist-to-PIP. Thumb:
   * tip-to-pinky-MCP over IP-to-pinky-MCP. Above `1` means the finger points away from the
   * palm.
   */
  readonly reach: number;
  /** Fingertip position. */
  readonly tip: Landmark;
  /** Fingertip velocity in normalized units per second. */
  readonly tipVelocity: Point3;
}

/**
 * Measurements derived from a hand's (smoothed) landmarks. Positions are in library
 * coordinates; `pinchDistance` is in hand-scale units (divided by `handScale`).
 */
export interface HandFeatures {
  /** Hand size in normalized image units (wrist to middle-finger MCP). */
  readonly handScale: number;
  /** Center of the palm. */
  readonly palmCenter: Landmark;
  /** Palm velocity in normalized units per second. */
  readonly palmVelocity: Point3;
  /** Thumb tip to index tip distance in hand-scale units. Small means pinching. */
  readonly pinchDistance: number;
  /** Per-finger state. */
  readonly fingers: Readonly<Record<FingerName, FingerFeatures>>;
}

/** A tracked hand as the library exposes it to apps. */
export interface Hand {
  /** Stable id while the hand stays in view, e.g. `"hand-3"`. */
  readonly id: string;
  /** The user's real hand (ADR-0007). */
  readonly handedness: Handedness;
  /** 21 landmarks in library coordinates (normalized, mirrored per options), smoothed. */
  readonly landmarks: Landmarks;
  /** 21 world landmarks in meters, if available. */
  readonly worldLandmarks?: Landmarks;
  /** Detection confidence, `0`..`1`. */
  readonly score: number;
  /** Derived measurements; present once the pipeline has computed them. */
  readonly features?: HandFeatures;
}

/** Measurements relating two hands in the same frame. */
export interface TwoHandFeatures {
  /** Ids of the two hands, left one on screen first. */
  readonly handIds: readonly [string, string];
  /** Distance between the palm centers, normalized units. */
  readonly distance: number;
  /** Direction from the first palm to the second, radians (image coordinates, `y` down). */
  readonly angle: number;
  /** Point halfway between the palm centers. */
  readonly midpoint: Landmark;
}

/** All hands seen in one processed video frame. */
export interface HandFrame {
  /** Frame time in milliseconds (same clock as `performance.now()`). */
  readonly timestamp: number;
  /** Hands in view, ordered by id. Hands briefly lost (within the grace period) are omitted. */
  readonly hands: readonly Hand[];
  /** Two-hand measurements when exactly two hands are in view. */
  readonly pair?: TwoHandFeatures;
}

/** Image sources a tracker can read a frame from. */
export type FrameSource =
  | HTMLVideoElement
  | HTMLCanvasElement
  | HTMLImageElement
  | ImageBitmap
  | OffscreenCanvas
  | ImageData
  | VideoFrame;

/** What the pipeline passes to {@link HandTracker.detect} for each frame. */
export interface TrackerInput {
  /** The frame to analyze. Replay and test trackers may ignore it. */
  readonly source?: FrameSource;
  /** Frame time in milliseconds; must increase between calls. */
  readonly timestamp: number;
}

/**
 * Turns video frames into raw hands. The library's only contact with a hand-tracking model
 * (ADR-0004). Implementations: MediaPipe (`hand-gestures/mediapipe`), replay (tests).
 */
export interface HandTracker {
  /** Short name for logs and errors, e.g. `"mediapipe"`. */
  readonly name: string;
  /** Loads the model and any assets. Called by `start()`; may be called again after `dispose()`. */
  init(): Promise<void>;
  /** Detects hands in one frame. */
  detect(input: TrackerInput): readonly RawHand[] | Promise<readonly RawHand[]>;
  /** Releases the model and any resources. */
  dispose(): void;
}

/** Lifecycle states of a handler instance (ADR-0006). */
export type HandlerStatus = 'idle' | 'starting' | 'running' | 'paused' | 'stopped' | 'disposed';

/** Fields every event carries. */
export interface BaseEvent {
  /** Time of the frame that produced the event, in milliseconds. */
  readonly timestamp: number;
}

/** A hand entered or left the view. */
export interface HandPresenceEvent extends BaseEvent {
  /** The hand; for `handleave`, as last seen. */
  readonly hand: Hand;
}

/** Every processed frame, for apps that want raw data. */
export interface FrameEvent extends BaseEvent {
  /** All hands in this frame. */
  readonly frame: HandFrame;
}

/** The handler's lifecycle status changed. */
export interface StatusChangeEvent extends BaseEvent {
  /** The new status. */
  readonly status: HandlerStatus;
  /** The status before the change. */
  readonly previous: HandlerStatus;
}

/** Something went wrong; also rejects `start()` when it happens during startup. */
export interface HandlerErrorEvent extends BaseEvent {
  /** What went wrong; check `error.code`. */
  readonly error: HandlerError;
}

/**
 * Events a handler emits, keyed by event type: lifecycle and presence events plus the gesture
 * events of {@link GestureEventMap}. Custom recognizers can extend this map through
 * declaration merging or the emitter's type parameter.
 */
export interface HandlerEventMap extends GestureEventMap {
  /** A hand appeared. */
  handenter: HandPresenceEvent;
  /**
   * A hand disappeared (missing longer than `handLossGraceMs`). Its gestures have already
   * ended.
   */
  handleave: HandPresenceEvent;
  /** Every processed frame, after all gesture events of that frame. */
  frame: FrameEvent;
  /** The lifecycle status changed. */
  statuschange: StatusChangeEvent;
  /** Something failed; the handler keeps running unless the status says otherwise. */
  error: HandlerErrorEvent;
}

/** Event type names of {@link HandlerEventMap}. */
export type HandlerEventType = keyof HandlerEventMap;
