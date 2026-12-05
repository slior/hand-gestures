import { direction2D, distance, distance2D, midpoint, sub, wrapAngle } from '../geometry';
import type { Point3 } from '../geometry';
import type { Hand, HandFeatures, HandFrame } from '../types';
import { LowHysteresis } from './hysteresis';
import { classifyPose, PoseStabilizer } from './pose';
import type {
  GestureEmission,
  GestureOptions,
  PinchEvent,
  HandPointerEvent,
  TwoFingerEvent,
  ZoomEvent,
} from './types';

/** Runs the v1 recognizers over processed frames and arbitrates between them (M4). */
export interface GestureEngine {
  /**
   * Processes one frame. `left` are hands that disappeared in this frame (past the grace
   * period); their active gestures end with `cancelled: true`. Returns events in emit order.
   */
  update(frame: HandFrame, left: readonly Hand[]): GestureEmission[];
  /** Ends every active gesture (`cancelled: true`) and forgets all hands, e.g. on stop. */
  reset(timestamp: number): GestureEmission[];
  /**
   * Replaces the options (already merged and validated by the caller). Gestures turned off
   * while active end with `cancelled: true`; the returned events report that.
   */
  configure(options: GestureOptions, timestamp: number): GestureEmission[];
}

interface Config {
  readonly poseEvents: boolean;
  readonly pinchEvents: boolean;
  readonly pointerOn: boolean;
  readonly twoFingerOn: boolean;
  readonly zoomOn: boolean;
  readonly stableMs: number;
  readonly enter: number;
  readonly exit: number;
  readonly minDurationMs: number;
  readonly tapMaxMs: number;
  readonly tapMaxMovement: number;
  readonly deadzone: number;
}

function resolve(options: GestureOptions): Config {
  const pose = options.pose === false ? {} : (options.pose ?? {});
  const pinch = options.pinch === false ? {} : (options.pinch ?? {});
  const zoom = typeof options.zoom === 'object' ? options.zoom : {};
  return {
    poseEvents: options.pose !== false,
    pinchEvents: options.pinch !== false,
    pointerOn: options.pointer !== false,
    twoFingerOn: options.twoFinger !== false,
    zoomOn: options.zoom !== false,
    stableMs: pose.stableMs ?? 80,
    enter: pinch.enter ?? 0.25,
    exit: pinch.exit ?? 0.4,
    minDurationMs: pinch.minDurationMs ?? 0,
    tapMaxMs: pinch.tapMaxMs ?? 300,
    tapMaxMovement: pinch.tapMaxMovement ?? 0.03,
    deadzone: zoom.deadzone ?? 0.02,
  };
}

interface Active<E> {
  readonly start: number;
  last: E;
}

interface PinchState extends Active<PinchEvent> {
  readonly origin: Point3;
  maxMovement: number;
}

interface HandState {
  hand: Hand;
  readonly pinch: LowHysteresis;
  readonly pose: PoseStabilizer;
  /** A two-hand zoom took over this hand's pinch: wait for a release before pinching again. */
  pinchBlocked: boolean;
  pinchGesture: PinchState | undefined;
  pointer: Active<HandPointerEvent> | undefined;
  twoFinger: Active<TwoFingerEvent> | undefined;
}

interface ZoomState extends Active<ZoomEvent> {
  readonly ids: readonly [string, string];
  readonly startPoints: readonly [Point3, Point3];
  readonly startDistance: number;
  readonly startAngle: number;
  readonly startCenter: Point3;
  /** `false` while both hands pinch but have not yet moved past the dead zone. */
  started: boolean;
}

const ZERO: Point3 = { x: 0, y: 0, z: 0 };

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function pinchPoint(features: HandFeatures): Point3 {
  return midpoint(features.fingers.thumb.tip, features.fingers.index.tip);
}

/** Creates a stateful {@link GestureEngine}. Pure logic; no DOM needed. */
export function createGestureEngine(options: GestureOptions = {}): GestureEngine {
  let config = resolve(options);

  const states = new Map<string, HandState>();
  let zoom: ZoomState | undefined;

  function stateFor(hand: Hand): HandState {
    let state = states.get(hand.id);
    if (!state) {
      state = {
        hand,
        pinch: new LowHysteresis(config.enter, config.exit, config.minDurationMs),
        pose: new PoseStabilizer(config.stableMs),
        pinchBlocked: false,
        pinchGesture: undefined,
        pointer: undefined,
        twoFinger: undefined,
      };
      states.set(hand.id, state);
    }
    state.hand = hand;
    return state;
  }

  // --- event builders -------------------------------------------------------------------

  function pinchEvent(
    hand: Hand,
    f: HandFeatures,
    timestamp: number,
    previous?: PinchEvent,
  ): PinchEvent {
    const position = pinchPoint(f);
    return {
      timestamp,
      hand,
      position,
      delta: previous ? sub(position, previous.position) : ZERO,
      strength: clamp01(1 - f.pinchDistance / config.exit),
    };
  }

  function pointerEvent(
    hand: Hand,
    f: HandFeatures,
    timestamp: number,
    previous?: HandPointerEvent,
  ): HandPointerEvent {
    const position = f.fingers.index.tip;
    return {
      timestamp,
      hand,
      position,
      delta: previous ? sub(position, previous.position) : ZERO,
      velocity: f.fingers.index.tipVelocity,
    };
  }

  function twoFingerEvent(
    hand: Hand,
    f: HandFeatures,
    timestamp: number,
    previous?: TwoFingerEvent,
  ): TwoFingerEvent {
    const a = f.fingers.index.tip;
    const b = f.fingers.middle.tip;
    const center = midpoint(a, b);
    return {
      timestamp,
      hand,
      positions: [a, b],
      center,
      delta: previous ? sub(center, previous.center) : ZERO,
      spread: f.handScale > 0 ? distance(a, b) / f.handScale : 0,
    };
  }

  // --- endings ---------------------------------------------------------------------------

  function endPinch(
    out: GestureEmission[],
    state: HandState,
    timestamp: number,
    cancelled: boolean,
    final?: PinchEvent,
  ): void {
    const active = state.pinchGesture;
    if (!active) return;
    state.pinchGesture = undefined;
    const last = final ?? { ...active.last, hand: state.hand, timestamp, delta: ZERO };
    const duration = timestamp - active.start;
    if (config.pinchEvents) {
      out.push({ type: 'pinchend', event: { ...last, duration, cancelled } });
      if (
        !cancelled &&
        duration <= config.tapMaxMs &&
        active.maxMovement <= config.tapMaxMovement
      ) {
        out.push({
          type: 'pinchtap',
          event: { timestamp, hand: state.hand, position: active.origin, duration },
        });
      }
    }
  }

  function endPointer(
    out: GestureEmission[],
    state: HandState,
    timestamp: number,
    cancelled: boolean,
  ): void {
    const active = state.pointer;
    if (!active) return;
    state.pointer = undefined;
    out.push({
      type: 'pointerend',
      event: {
        ...active.last,
        hand: state.hand,
        timestamp,
        delta: ZERO,
        duration: timestamp - active.start,
        cancelled,
      },
    });
  }

  function endTwoFinger(
    out: GestureEmission[],
    state: HandState,
    timestamp: number,
    cancelled: boolean,
  ): void {
    const active = state.twoFinger;
    if (!active) return;
    state.twoFinger = undefined;
    out.push({
      type: 'twofingerend',
      event: {
        ...active.last,
        hand: state.hand,
        timestamp,
        delta: ZERO,
        duration: timestamp - active.start,
        cancelled,
      },
    });
  }

  function endZoom(out: GestureEmission[], timestamp: number, cancelled: boolean): void {
    if (!zoom) return;
    const active = zoom;
    zoom = undefined;
    // Hands still pinching must release before they can start a one-hand pinch.
    for (const id of active.ids) {
      const state = states.get(id);
      if (state?.pinch.active) state.pinchBlocked = true;
    }
    // A zoom that never left its dead zone was never reported.
    if (!active.started) return;
    const [a, b] = active.ids;
    const hands: [Hand, Hand] = [
      states.get(a)?.hand ?? active.last.hands[0],
      states.get(b)?.hand ?? active.last.hands[1],
    ];
    out.push({
      type: 'zoomend',
      event: { ...active.last, hands, timestamp, duration: timestamp - active.start, cancelled },
    });
  }

  function endHand(out: GestureEmission[], state: HandState, timestamp: number): void {
    if (zoom?.ids.includes(state.hand.id)) endZoom(out, timestamp, true);
    endPinch(out, state, timestamp, true);
    endPointer(out, state, timestamp, true);
    endTwoFinger(out, state, timestamp, true);
  }

  // --- zoom ------------------------------------------------------------------------------

  function zoomEvent(
    first: Hand,
    second: Hand,
    timestamp: number,
    reference?: ZoomState,
  ): ZoomEvent | undefined {
    if (!first.features || !second.features) return undefined;
    const p1 = pinchPoint(first.features);
    const p2 = pinchPoint(second.features);
    const center = midpoint(p1, p2);
    const d = distance2D(p1, p2);
    const angle = direction2D(p1, p2);
    return {
      timestamp,
      hands: [first, second],
      center,
      scale: reference && reference.startDistance > 0 ? d / reference.startDistance : 1,
      rotation: reference ? wrapAngle(angle - reference.startAngle) : 0,
      pan: reference ? sub(center, reference.startCenter) : ZERO,
    };
  }

  function updateZoom(out: GestureEmission[], visible: readonly Hand[], timestamp: number): void {
    if (zoom) {
      const [a, b] = zoom.ids;
      const sa = states.get(a);
      const sb = states.get(b);
      if (!sa || !sb) {
        endZoom(out, timestamp, true);
        return;
      }
      if (!sa.pinch.active || !sb.pinch.active) {
        endZoom(out, timestamp, false);
        return;
      }
      // Both hands visible this frame: report. Otherwise hold until they return or leave.
      const ha = visible.find((h) => h.id === a);
      const hb = visible.find((h) => h.id === b);
      if (!ha || !hb) return;
      const event = zoomEvent(ha, hb, timestamp, zoom);
      if (!event) return;
      if (!zoom.started) {
        const [s1, s2] = zoom.startPoints;
        const moved = Math.max(
          distance2D(pinchPoint(ha.features as HandFeatures), s1),
          distance2D(pinchPoint(hb.features as HandFeatures), s2),
        );
        if (moved < config.deadzone) return;
        zoom.started = true;
        zoom.last = event;
        out.push({ type: 'zoomstart', event });
        return;
      }
      zoom.last = event;
      out.push({ type: 'zoom', event });
      return;
    }

    const pinching = visible.filter((h) => {
      const state = states.get(h.id);
      return state?.pinch.active === true && h.features !== undefined;
    });
    if (visible.length !== 2 || pinching.length !== 2) return;
    const [x, y] = pinching as [Hand, Hand];
    // Order the hands left to right on screen at the start.
    const [first, second] =
      (x.features?.palmCenter.x ?? 0) <= (y.features?.palmCenter.x ?? 0) ? [x, y] : [y, x];
    const event = zoomEvent(first, second, timestamp);
    if (!event) return;
    for (const hand of [first, second]) {
      const state = states.get(hand.id);
      if (state) endPinch(out, state, timestamp, true);
    }
    const p1 = pinchPoint(first.features as HandFeatures);
    const p2 = pinchPoint(second.features as HandFeatures);
    zoom = {
      start: timestamp,
      last: event,
      ids: [first.id, second.id],
      startPoints: [p1, p2],
      startDistance: distance2D(p1, p2),
      startAngle: direction2D(p1, p2),
      startCenter: event.center,
      started: config.deadzone <= 0,
    };
    if (zoom.started) out.push({ type: 'zoomstart', event });
  }

  // --- per-hand gestures -----------------------------------------------------------------

  function updateHand(out: GestureEmission[], state: HandState, timestamp: number): void {
    const hand = state.hand;
    const f = hand.features;
    if (!f) return;
    const pinching = state.pinch.active;
    if (!pinching) state.pinchBlocked = false;
    const inZoom = zoom?.ids.includes(hand.id) === true;
    const pose = state.pose.pose;

    const wantPinch = config.pinchEvents && pinching && !inZoom && !state.pinchBlocked;
    const wantPointer = config.pointerOn && !pinching && !inZoom && pose === 'point';
    const wantTwoFinger = config.twoFingerOn && !pinching && !inZoom && pose === 'two-finger';

    // Ends first, so an app never sees two gestures of one hand overlap.
    if (!wantPinch && state.pinchGesture) {
      const final = pinchEvent(hand, f, timestamp, state.pinchGesture.last);
      endPinch(out, state, timestamp, inZoom, final);
    }
    if (!wantPointer) endPointer(out, state, timestamp, false);
    if (!wantTwoFinger) endTwoFinger(out, state, timestamp, false);

    if (wantPinch) {
      const active = state.pinchGesture;
      const event = pinchEvent(hand, f, timestamp, active?.last);
      if (active) {
        active.last = event;
        active.maxMovement = Math.max(active.maxMovement, distance(event.position, active.origin));
        out.push({ type: 'pinchmove', event });
      } else {
        state.pinchGesture = {
          start: timestamp,
          last: event,
          origin: event.position,
          maxMovement: 0,
        };
        out.push({ type: 'pinchstart', event });
      }
    }
    if (wantPointer) {
      const active = state.pointer;
      const event = pointerEvent(hand, f, timestamp, active?.last);
      if (active) {
        active.last = event;
        out.push({ type: 'pointermove', event });
      } else {
        state.pointer = { start: timestamp, last: event };
        out.push({ type: 'pointerstart', event });
      }
    }
    if (wantTwoFinger) {
      const active = state.twoFinger;
      const event = twoFingerEvent(hand, f, timestamp, active?.last);
      if (active) {
        active.last = event;
        out.push({ type: 'twofingermove', event });
      } else {
        state.twoFinger = { start: timestamp, last: event };
        out.push({ type: 'twofingerstart', event });
      }
    }
  }

  return {
    update(frame, left) {
      const out: GestureEmission[] = [];
      const timestamp = frame.timestamp;

      for (const hand of left) {
        const state = states.get(hand.id);
        if (!state) continue;
        state.hand = hand;
        endHand(out, state, timestamp);
        states.delete(hand.id);
      }

      const visible = frame.hands.filter((h) => h.features !== undefined);
      for (const hand of visible) {
        const state = stateFor(hand);
        const f = hand.features as HandFeatures;
        const pinching = state.pinch.update(f.pinchDistance, timestamp);
        const change = state.pose.update(classifyPose(f, hand.landmarks, pinching), timestamp);
        if (change && config.poseEvents) {
          out.push({ type: 'posechange', event: { timestamp, hand, ...change } });
        }
      }

      if (config.zoomOn) updateZoom(out, visible, timestamp);
      for (const hand of visible) {
        const state = states.get(hand.id);
        if (state) updateHand(out, state, timestamp);
      }
      return out;
    },

    configure(next, timestamp) {
      const out: GestureEmission[] = [];
      const updated = resolve(next);
      // End what is being turned off while the old settings still apply.
      if (!updated.zoomOn) endZoom(out, timestamp, true);
      for (const state of states.values()) {
        if (!updated.pinchEvents) endPinch(out, state, timestamp, true);
        if (!updated.pointerOn) endPointer(out, state, timestamp, true);
        if (!updated.twoFingerOn) endTwoFinger(out, state, timestamp, true);
      }
      config = updated;
      for (const state of states.values()) {
        state.pinch.configure(config.enter, config.exit, config.minDurationMs);
        state.pose.stableMs = config.stableMs;
      }
      return out;
    },

    reset(timestamp) {
      const out: GestureEmission[] = [];
      endZoom(out, timestamp, true);
      for (const state of states.values()) endHand(out, state, timestamp);
      states.clear();
      return out;
    },
  };
}
