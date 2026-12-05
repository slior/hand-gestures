import type { EmitterOptions, Listener, Unsubscribe } from './emitter';
import { Emitter } from './emitter';
import { HandlerError, isHandlerError } from './errors';
import { createGestureEngine } from './gestures/engine';
import type { GestureEmission, GestureOptions } from './gestures/types';
import {
  checkNumber,
  mergeGestureOptions,
  positive,
  validateGestureOptions,
  validateProcessorOptions,
} from './options';
import type { FrameProcessorOptions } from './pipeline/processor';
import type { Emit, Recognizer } from './recognizer';
import { createFrameProcessor } from './pipeline/processor';
import type { FrameSchedulerFactory, FrameScheduler } from './scheduler';
import { createFrameScheduler } from './scheduler';
import type {
  Hand,
  HandFrame,
  HandlerEventMap,
  HandlerStatus,
  HandTracker,
  RawHand,
} from './types';
import type { VideoInput, VideoSource } from './video-source';
import { openVideoSource } from './video-source';

/** Options for {@link createHandler}. */
export interface HandlerOptions extends FrameProcessorOptions {
  /** Hand tracker, e.g. `createMediaPipeTracker()` from `hand-gestures/mediapipe`. */
  readonly tracker: HandTracker;
  /**
   * Video input. A `<video>` with a source is used as is; a `<video>` without one gets the
   * camera attached (handy for showing the preview); a `MediaStream` is used directly.
   * Omit to open the default camera into a hidden video element.
   */
  readonly video?: VideoInput;
  /** Camera constraints when the library opens the camera. Default: front camera, 720p. */
  readonly camera?: MediaTrackConstraints;
  /** Most frames processed per second. Default `30`. */
  readonly maxFps?: number;
  /** Pause while the page is hidden and resume when visible again. Default `true`. */
  readonly autoPause?: boolean;
  /** Called when an event listener throws. Default: `reportError` or `console.error`. */
  readonly onListenerError?: EmitterOptions<HandlerEventMap>['onListenerError'];
  /**
   * Gesture options: thresholds, timing, finger shapes, and `false` to turn a gesture off.
   * Change them later with {@link Handler.setGestureOptions}.
   */
  readonly gestures?: GestureOptions;
  /** Advanced: replaces the frame loop (tests, custom timing). */
  readonly scheduler?: FrameSchedulerFactory;
}

/**
 * A hand-gesture handler instance (ADR-0006). `Events` grows with every custom recognizer
 * added through {@link Handler.use}.
 */
export interface Handler<Events extends HandlerEventMap = HandlerEventMap> {
  /** Current lifecycle status. */
  readonly status: HandlerStatus;
  /** The video being analyzed, once started. */
  readonly video: HTMLVideoElement | undefined;
  /** The current gesture options, as passed (defaults are not filled in). */
  readonly gestureOptions: GestureOptions;
  /** The most recent frame, or `undefined` before the first one. */
  readonly lastFrame: HandFrame | undefined;
  /** Adds a listener. Returns a function that removes it. */
  on<K extends keyof Events>(type: K, listener: Listener<Events[K]>): Unsubscribe;
  /** Adds a one-time listener. Returns a function that removes it. */
  once<K extends keyof Events>(type: K, listener: Listener<Events[K]>): Unsubscribe;
  /** Removes a listener. */
  off<K extends keyof Events>(type: K, listener: Listener<Events[K]>): void;
  /**
   * Adds a custom recognizer (see `defineRecognizer`). It runs on every frame after the
   * built-in gestures, in the order added. Returns this handler, typed with the recognizer's
   * events. Adding the same instance twice does nothing.
   */
  use<E extends object>(recognizer: Recognizer<E>): Handler<Events & E>;
  /**
   * Changes gesture options while running, e.g. from a settings panel. Sections passed as
   * objects are merged into the current ones field by field (`{ pinch: { enter: 0.2 } }` keeps
   * the other pinch settings); `false`/`true` turn a gesture off or on. Gestures turned off
   * while active end with `cancelled: true`. Throws `invalid-options` and changes nothing if
   * the result is invalid.
   */
  setGestureOptions(options: GestureOptions): void;
  /**
   * Opens the video (asking for camera permission if needed), loads the tracker and starts
   * processing. Resolves when running. Rejects with a {@link HandlerError} (also emitted as
   * `error`) if anything fails; the handler is then `stopped` and can be started again.
   */
  start(): Promise<void>;
  /** Stops processing and releases the camera and the tracker. `start()` may be called again. */
  stop(): void;
  /** Stops processing but keeps the camera and tracker ready. */
  pause(): void;
  /** Continues after `pause()`. */
  resume(): void;
  /** Stops and removes all listeners. The instance cannot be used afterwards. */
  dispose(): void;
}

type AnyRecognizer = Recognizer<Record<string, unknown>>;

function validateHandlerOptions(options: HandlerOptions): void {
  if (typeof options !== 'object' || options === null || !options.tracker) {
    throw new HandlerError('invalid-options', 'createHandler needs a tracker');
  }
  checkNumber('maxFps', options.maxFps, positive, '> 0');
  validateProcessorOptions(options);
  validateGestureOptions(options.gestures);
}

function now(): number {
  return typeof performance === 'undefined' ? Date.now() : performance.now();
}

/**
 * Creates a handler. Nothing happens until `start()` is called: no camera, no model download.
 *
 * ```ts
 * const handler = createHandler({ tracker: createMediaPipeTracker() });
 * handler.on('handenter', (e) => console.log('hello', e.hand.handedness));
 * await handler.start();
 * ```
 */
export function createHandler(options: HandlerOptions): Handler {
  validateHandlerOptions(options);
  const emitter = new Emitter<HandlerEventMap>(
    options.onListenerError ? { onListenerError: options.onListenerError } : {},
  );
  const tracker = options.tracker;
  const schedulerFactory = options.scheduler ?? createFrameScheduler;
  const maxFps = options.maxFps ?? 30;
  const autoPause = options.autoPause ?? true;
  let gestureOptions: GestureOptions = options.gestures ?? {};
  const processor = createFrameProcessor(options, gestureOptions.fingers);
  const gestures = createGestureEngine(gestureOptions);
  const recognizers: AnyRecognizer[] = [];
  // Custom recognizers emit event types the built-in map does not know.
  const emitCustom = emitter.emit.bind(emitter) as unknown as Emit<Record<string, unknown>>;

  let status: HandlerStatus = 'idle';
  let source: VideoSource | undefined;
  let scheduler: FrameScheduler | undefined;
  let trackerReady = false;
  let lastFrame: HandFrame | undefined;
  let pausedByVisibility = false;
  /** Increments on every start/stop so stale async work can tell it was cancelled. */
  let generation = 0;

  function setStatus(next: HandlerStatus): void {
    if (next === status) return;
    const previous = status;
    status = next;
    emitter.emit('statuschange', { timestamp: now(), status: next, previous });
  }

  function emitError(error: HandlerError): void {
    emitter.emit('error', { timestamp: now(), error });
  }

  function assertUsable(method: string): void {
    if (status === 'disposed') {
      throw new HandlerError('invalid-state', `${method}() called after dispose()`);
    }
  }

  function emitGestures(emissions: readonly GestureEmission[]): void {
    // The union of {type, event} pairs does not narrow into emit's generic signature.
    for (const { type, event } of emissions) emitter.emit(type, event as never);
  }

  function runRecognizers(run: (recognizer: AnyRecognizer) => void): void {
    for (const recognizer of recognizers) {
      try {
        run(recognizer);
      } catch (error) {
        emitError(
          new HandlerError('recognizer-failed', `Recognizer "${recognizer.name}" failed`, {
            cause: error,
          }),
        );
      }
    }
  }

  function emitLeaves(hands: readonly Hand[], timestamp: number): void {
    for (const hand of hands) emitter.emit('handleave', { timestamp, hand });
  }

  async function processFrame(timestamp: number): Promise<void> {
    const gen = generation;
    let raw: readonly RawHand[];
    try {
      raw = await tracker.detect({ ...(source && { source: source.video }), timestamp });
    } catch (error) {
      if (gen !== generation) return;
      emitError(
        isHandlerError(error)
          ? error
          : new HandlerError('tracker-failed', `Tracker "${tracker.name}" failed on a frame`, {
              cause: error,
            }),
      );
      return;
    }
    // Ignore results that arrive after stop()/pause().
    if (gen !== generation || status !== 'running') return;
    const { frame, entered, left } = processor.process(raw, timestamp);
    lastFrame = frame;
    for (const hand of entered) emitter.emit('handenter', { timestamp, hand });
    // Gestures of hands that left end before their handleave.
    emitGestures(gestures.update(frame, left));
    runRecognizers((r) => r.update({ frame, left }, emitCustom));
    emitLeaves(left, timestamp);
    emitter.emit('frame', { timestamp, frame });
  }

  function startLoop(): void {
    if (!source) return;
    scheduler ??= schedulerFactory({
      video: source.video,
      maxFps,
      onFrame: processFrame,
      onError: (error) =>
        emitError(new HandlerError('tracker-failed', 'Frame processing failed', { cause: error })),
    });
    scheduler.start();
  }

  function stopLoop(): void {
    scheduler?.stop();
    generation++;
  }

  function endHands(): void {
    const timestamp = now();
    emitGestures(gestures.reset(timestamp));
    runRecognizers((r) => r.reset?.(timestamp, emitCustom));
    emitLeaves(processor.reset(), timestamp);
    lastFrame = undefined;
  }

  function onVisibilityChange(): void {
    if (document.visibilityState === 'hidden' && status === 'running') {
      pausedByVisibility = true;
      handler.pause();
    } else if (document.visibilityState === 'visible' && pausedByVisibility) {
      pausedByVisibility = false;
      if (status === 'paused') handler.resume();
    }
  }

  function release(): void {
    scheduler = undefined;
    source?.release();
    source = undefined;
    if (trackerReady) {
      trackerReady = false;
      try {
        tracker.dispose();
      } catch {
        // Disposal failures are not actionable for the app.
      }
    }
    if (autoPause && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
    pausedByVisibility = false;
  }

  const handler: Handler = {
    get status() {
      return status;
    },
    get video() {
      return source?.video;
    },
    get lastFrame() {
      return lastFrame;
    },
    get gestureOptions() {
      return gestureOptions;
    },
    on: (type, listener) => emitter.on(type, listener),
    once: (type, listener) => emitter.once(type, listener),
    off: (type, listener) => emitter.off(type, listener),

    setGestureOptions(update) {
      assertUsable('setGestureOptions');
      validateGestureOptions(update);
      const merged = mergeGestureOptions(gestureOptions, update);
      validateGestureOptions(merged);
      gestureOptions = merged;
      processor.setFingerOptions(merged.fingers ?? {});
      emitGestures(gestures.configure(merged, now()));
    },

    use(recognizer) {
      assertUsable('use');
      const r = recognizer as unknown as AnyRecognizer;
      if (!recognizers.includes(r)) recognizers.push(r);
      // Same instance; only the static type gains the recognizer's events.
      return handler as never;
    },

    async start() {
      assertUsable('start');
      if (status === 'running' || status === 'starting') return;
      if (status === 'paused') {
        handler.resume();
        return;
      }
      const gen = ++generation;
      setStatus('starting');
      try {
        await Promise.all([
          openVideoSource(options.video, options.camera).then((s) => {
            if (gen !== generation) s.release();
            else source = s;
            return s;
          }),
          tracker.init().then(
            () => {
              if (gen === generation) trackerReady = true;
              else tracker.dispose();
            },
            (error: unknown) => {
              throw isHandlerError(error)
                ? error
                : new HandlerError(
                    'model-load-failed',
                    `Tracker "${tracker.name}" failed to load`,
                    { cause: error },
                  );
            },
          ),
        ]);
      } catch (error) {
        if (gen === generation) {
          release();
          setStatus('stopped');
        }
        const failure = isHandlerError(error)
          ? error
          : new HandlerError('unsupported', 'Failed to start', { cause: error });
        emitError(failure);
        throw failure;
      }
      if (gen !== generation) return; // stop() or dispose() was called while starting
      if (autoPause && typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', onVisibilityChange);
      }
      setStatus('running');
      startLoop();
    },

    stop() {
      assertUsable('stop');
      if (status === 'idle' || status === 'stopped') return;
      stopLoop();
      endHands();
      release();
      setStatus('stopped');
    },

    pause() {
      assertUsable('pause');
      if (status !== 'running') return;
      stopLoop();
      setStatus('paused');
    },

    resume() {
      assertUsable('resume');
      if (status !== 'paused') return;
      pausedByVisibility = false;
      setStatus('running');
      startLoop();
    },

    dispose() {
      if (status === 'disposed') return;
      if (status !== 'idle' && status !== 'stopped') handler.stop();
      generation++;
      setStatus('disposed');
      emitter.clear();
    },
  };

  return handler;
}
