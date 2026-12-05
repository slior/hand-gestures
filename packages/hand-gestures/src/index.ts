// hand-gestures: public entry point. See docs/architecture.md.

export { Emitter } from './emitter';
export type { EmitterOptions, Listener, ListenerErrorHandler, Unsubscribe } from './emitter';

export { HandlerError, isHandlerError } from './errors';
export type { HandlerErrorCode } from './errors';

export {
  FINGERS,
  FINGER_CHAINS,
  LANDMARK,
  LANDMARK_COUNT,
  add,
  angleAt,
  angleBetween,
  centroid,
  cross,
  direction2D,
  distance,
  distance2D,
  dot,
  length,
  lerp,
  midpoint,
  normalize,
  point,
  scale,
  sub,
  wrapAngle,
} from './geometry';
export type { FingerChain, FingerName, LandmarkIndex, LandmarkName, Point3 } from './geometry';

export type {
  BaseEvent,
  HandlerErrorEvent,
  FingerFeatures,
  FrameEvent,
  FrameSource,
  Hand,
  HandFeatures,
  HandFrame,
  HandPresenceEvent,
  HandTracker,
  Handedness,
  HandlerEventMap,
  HandlerEventType,
  HandlerStatus,
  Landmark,
  Landmarks,
  RawHand,
  StatusChangeEvent,
  TrackerInput,
} from './types';
