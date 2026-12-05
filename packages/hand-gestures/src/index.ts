// hand-gestures: public entry point. See docs/architecture.md.

export { createHandler } from './handler';
export type { Handler, HandlerOptions } from './handler';
export type { VideoInput } from './video-source';
export type {
  FrameCallback,
  FrameScheduler,
  FrameSchedulerFactory,
  FrameSchedulerOptions,
} from './scheduler';
export type { SmoothingOptions } from './pipeline/one-euro';
export type { FrameProcessorOptions } from './pipeline/processor';
export { defineRecognizer } from './recognizer';
export type {
  Emit,
  Recognizer,
  RecognizerFactory,
  RecognizerHooks,
  RecognizerInput,
} from './recognizer';
export { toBox, toElement } from './coordinates';
export type { ObjectFit, PixelPoint, Size, ToElementOptions } from './coordinates';
export { LowHysteresis } from './gestures/hysteresis';
export { classifyPose } from './gestures/pose';
export type {
  GestureEnd,
  GestureEventMap,
  GestureOptions,
  HandGestureEvent,
  HandPointerEndEvent,
  HandPointerEvent,
  PinchEndEvent,
  PinchEvent,
  PinchOptions,
  PinchTapEvent,
  Pose,
  PoseChangeEvent,
  PoseOptions,
  TwoFingerEndEvent,
  TwoFingerEvent,
  ZoomEndEvent,
  ZoomEvent,
  ZoomOptions,
} from './gestures/types';
export type { FingerOptions } from './pipeline/features';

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
  TwoHandFeatures,
} from './types';
