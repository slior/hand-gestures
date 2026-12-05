import type { Point3 } from '../geometry';
import type { FingerOptions } from '../pipeline/features';
import type { BaseEvent, Hand } from '../types';

/** Static hand shapes recognized by the `pose` recognizer. */
export type Pose = 'open' | 'fist' | 'point' | 'two-finger' | 'pinch' | 'thumbs-up' | 'unknown';

/** An event about one hand. */
export interface HandGestureEvent extends BaseEvent {
  /** The hand making the gesture, as of this frame. */
  readonly hand: Hand;
}

/** The stable pose of a hand changed. */
export interface PoseChangeEvent extends HandGestureEvent {
  /** The new stable pose. */
  readonly pose: Pose;
  /** The pose before, or `undefined` for a hand's first pose. */
  readonly previous: Pose | undefined;
}

/** Fields shared by the end events of continuous gestures. */
export interface GestureEnd {
  /** Milliseconds since the gesture started. */
  readonly duration: number;
  /**
   * `true` when the gesture ended because the hand was lost, the handler stopped, or another
   * gesture took over (e.g. a pinch turning into a two-hand zoom), not by the user releasing it.
   */
  readonly cancelled: boolean;
}

/** Thumb and index fingertips together. */
export interface PinchEvent extends HandGestureEvent {
  /** Midpoint between the thumb and index tips. */
  readonly position: Point3;
  /** Movement since the previous event of this pinch. */
  readonly delta: Point3;
  /** How tightly pinched, `0`..`1`. */
  readonly strength: number;
}

/** The pinch ended: released, or `cancelled`. */
export interface PinchEndEvent extends PinchEvent, GestureEnd {}

/** A short pinch and release without much movement: an "air click". */
export interface PinchTapEvent extends HandGestureEvent {
  /** Where the pinch started. */
  readonly position: Point3;
  /** How long the pinch lasted, ms. */
  readonly duration: number;
}

/** One-finger tracking: the index fingertip of a pointing hand. */
export interface HandPointerEvent extends HandGestureEvent {
  /** Index fingertip. */
  readonly position: Point3;
  /** Movement since the previous event of this pointer. */
  readonly delta: Point3;
  /** Fingertip velocity in normalized units per second. */
  readonly velocity: Point3;
}

/** The pointer ended: the hand changed pose, started pinching, or `cancelled`. */
export interface HandPointerEndEvent extends HandPointerEvent, GestureEnd {}

/** Two-finger tracking: index and middle fingertips of one hand. */
export interface TwoFingerEvent extends HandGestureEvent {
  /** Index and middle fingertips. */
  readonly positions: readonly [Point3, Point3];
  /** Midpoint of the two fingertips. */
  readonly center: Point3;
  /** Movement of the center since the previous event. */
  readonly delta: Point3;
  /** Distance between the fingertips in hand-scale units. */
  readonly spread: number;
}

/** Two-finger tracking ended: the hand changed pose, or `cancelled`. */
export interface TwoFingerEndEvent extends TwoFingerEvent, GestureEnd {}

/** Two hands pinching: zoom, rotate and pan. */
export interface ZoomEvent extends BaseEvent {
  /** The two hands, in the order they had on screen (left first) when the zoom started. */
  readonly hands: readonly [Hand, Hand];
  /** Midpoint between the two pinch points. */
  readonly center: Point3;
  /** Distance between the pinch points relative to the start (`1` = unchanged). */
  readonly scale: number;
  /** Rotation of the line between the pinch points since the start, radians, `-π`..`π`. */
  readonly rotation: number;
  /** Movement of the center since the start. */
  readonly pan: Point3;
}

/** The zoom ended: a hand released its pinch, or `cancelled`. */
export interface ZoomEndEvent extends ZoomEvent, GestureEnd {}

/** Gesture events, merged into the handler's event map. */
export interface GestureEventMap {
  /** A hand's stable pose changed (open, fist, point, two-finger, pinch, thumbs-up, unknown). */
  posechange: PoseChangeEvent;
  /** Thumb and index tips came together. */
  pinchstart: PinchEvent;
  /** Every frame while pinching. */
  pinchmove: PinchEvent;
  /** The pinch was released or cancelled. */
  pinchend: PinchEndEvent;
  /** A short pinch without much movement ended: an "air click". After its `pinchend`. */
  pinchtap: PinchTapEvent;
  /** The hand started pointing with the index finger. */
  pointerstart: HandPointerEvent;
  /** Every frame while pointing. */
  pointermove: HandPointerEvent;
  /** Pointing ended. */
  pointerend: HandPointerEndEvent;
  /** The hand started showing index and middle fingers. */
  twofingerstart: TwoFingerEvent;
  /** Every frame while showing two fingers. */
  twofingermove: TwoFingerEvent;
  /** Two-finger tracking ended. */
  twofingerend: TwoFingerEndEvent;
  /** Both hands pinch and moved past the dead zone. */
  zoomstart: ZoomEvent;
  /** Every frame while zooming. */
  zoom: ZoomEvent;
  /** A hand released, or the zoom was cancelled. */
  zoomend: ZoomEndEvent;
}

/** One gesture event ready to emit. */
export type GestureEmission = {
  [K in keyof GestureEventMap]: { readonly type: K; readonly event: GestureEventMap[K] };
}[keyof GestureEventMap];

/** Pinch tuning. Distances are thumb-index tip distance in hand-scale units. */
export interface PinchOptions {
  /** A pinch starts below this distance. Default `0.25`. */
  readonly enter?: number;
  /** A pinch ends above this distance. Default `0.4`. */
  readonly exit?: number;
  /** The distance must stay below `enter` this long (ms) before a pinch starts. Default `0`. */
  readonly minDurationMs?: number;
  /** Longest pinch (ms) that still counts as a tap. Default `300`. */
  readonly tapMaxMs?: number;
  /** Most movement (normalized units) during a tap. Default `0.03`. */
  readonly tapMaxMovement?: number;
}

/** Pose tuning. */
export interface PoseOptions {
  /** A new pose must hold this long (ms) before `posechange`. Default `80`. */
  readonly stableMs?: number;
}

/** Two-hand zoom tuning. */
export interface ZoomOptions {
  /**
   * How far (normalized units) either pinch point must move after both hands pinch before
   * `zoomstart`, so a steady two-hand pinch does not report jitter as zooming. The event
   * values are still measured from where the hands started pinching. Default `0.02`.
   */
  readonly deadzone?: number;
}

/**
 * Gesture options. Pass `false` to turn a gesture off. Pose and pinch detection always run
 * because other gestures build on them; turning them off only silences their events.
 */
export interface GestureOptions {
  /** Pose timing, or `false` to silence `posechange`. */
  readonly pose?: PoseOptions | false;
  /** Pinch thresholds and tap limits, or `false` to silence pinch events. */
  readonly pinch?: PinchOptions | false;
  /** `false` turns off one-finger pointer tracking. */
  readonly pointer?: boolean;
  /** `false` turns off two-finger tracking. */
  readonly twoFinger?: boolean;
  /** Zoom tuning, or `false` to turn off two-hand zoom (each hand then pinches on its own). */
  readonly zoom?: ZoomOptions | boolean;
  /** When fingers count as extended; affects every pose. */
  readonly fingers?: FingerOptions;
}
