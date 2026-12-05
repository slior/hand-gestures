/** Called once per frame to process; the scheduler waits for a returned promise. */
export type FrameCallback = (timestamp: number) => void | Promise<void>;

/** Drives the processing loop. */
export interface FrameScheduler {
  /** Starts calling `onFrame`. */
  start(): void;
  /** Stops calling `onFrame`; a frame in progress still finishes. */
  stop(): void;
  /** `true` between `start()` and `stop()`. */
  readonly running: boolean;
}

/** What a {@link FrameSchedulerFactory} receives. */
export interface FrameSchedulerOptions {
  /** Video to pull frames from. */
  readonly video: HTMLVideoElement;
  /** Upper bound on processed frames per second. */
  readonly maxFps: number;
  /** Processing for one frame. */
  readonly onFrame: FrameCallback;
  /** Reports errors thrown by `onFrame`. */
  readonly onError: (error: unknown) => void;
}

/** Creates a {@link FrameScheduler}; replaceable for tests or custom timing. */
export type FrameSchedulerFactory = (options: FrameSchedulerOptions) => FrameScheduler;

const HAVE_CURRENT_DATA = 2;

type VideoWithFrameCallback = HTMLVideoElement & {
  requestVideoFrameCallback?(cb: () => void): number;
  cancelVideoFrameCallback?(handle: number): void;
};

/**
 * Default scheduler: `requestVideoFrameCallback` when available (one call per new video
 * frame), otherwise `requestAnimationFrame`. Skips frames while the previous one is still
 * processing, frames faster than `maxFps`, and frames before the video has data. Timestamps
 * come from `performance.now()` and strictly increase.
 */
export const createFrameScheduler: FrameSchedulerFactory = (options) => {
  const video = options.video as VideoWithFrameCallback;
  const useVideoCallback = typeof video.requestVideoFrameCallback === 'function';
  const minInterval = options.maxFps > 0 ? 1000 / options.maxFps : 0;

  let running = false;
  let busy = false;
  let handle: number | undefined;
  let last = -Infinity;

  function schedule(): void {
    if (!running) return;
    handle = useVideoCallback
      ? video.requestVideoFrameCallback!(tick)
      : requestAnimationFrame(tick);
  }

  function tick(): void {
    handle = undefined;
    if (!running) return;
    const now = performance.now();
    // 1 ms slack so 30 fps on a 60 Hz display does not drop to 20 fps.
    const due = now - last >= minInterval - 1;
    if (!busy && due && video.readyState >= HAVE_CURRENT_DATA) {
      const timestamp = now > last ? now : last + 1;
      last = timestamp;
      busy = true;
      Promise.resolve()
        .then(() => options.onFrame(timestamp))
        .catch(options.onError)
        .finally(() => {
          busy = false;
        });
    }
    schedule();
  }

  return {
    get running() {
      return running;
    },
    start() {
      if (running) return;
      running = true;
      schedule();
    },
    stop() {
      running = false;
      if (handle !== undefined) {
        if (useVideoCallback) video.cancelVideoFrameCallback?.(handle);
        else cancelAnimationFrame(handle);
        handle = undefined;
      }
    },
  };
};
