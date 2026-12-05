import type {
  HandLandmarker,
  HandLandmarkerOptions,
  HandLandmarkerResult,
} from '@mediapipe/tasks-vision';
import { HandlerError } from '../errors';
import { checkNumber, unit } from '../options';
import type { Handedness, HandTracker, Landmark, RawHand, TrackerInput } from '../types';

/** The `@mediapipe/tasks-vision` exports this adapter uses. */
export interface MediaPipeVisionModule {
  readonly FilesetResolver: typeof import('@mediapipe/tasks-vision').FilesetResolver;
  readonly HandLandmarker: typeof import('@mediapipe/tasks-vision').HandLandmarker;
}

/** Version of `@mediapipe/tasks-vision` the default WASM URL points to. */
export const MEDIAPIPE_WASM_VERSION: string = '1.3.0';

/**
 * Default location of the MediaPipe WASM files (jsDelivr). Pinned to
 * {@link MEDIAPIPE_WASM_VERSION}; if your app installs a different version of
 * `@mediapipe/tasks-vision`, pass a matching `wasmBaseUrl` (ADR-0011).
 */
export const DEFAULT_WASM_BASE_URL: string = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_WASM_VERSION}/wasm`;

/** Default hand landmark model: Google-hosted `hand_landmarker.task`, float16 (about 7.8 MB). */
export const DEFAULT_MODEL_URL: string =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

/** Options for {@link createMediaPipeTracker}. */
export interface MediaPipeTrackerOptions {
  /** Most hands to detect. Default `2`. */
  readonly numHands?: number;
  /** Run on the GPU (WebGL) or CPU (WASM). Default `'GPU'`. */
  readonly delegate?: 'GPU' | 'CPU';
  /** If the GPU delegate fails to start, retry on the CPU. Default `true`. */
  readonly cpuFallback?: boolean;
  /** Minimum palm detection confidence, `0`..`1`. Default `0.5`. */
  readonly minHandDetectionConfidence?: number;
  /** Minimum hand presence confidence, `0`..`1`. Default `0.5`. */
  readonly minHandPresenceConfidence?: number;
  /** Minimum tracking confidence, `0`..`1`. Default `0.5`. */
  readonly minTrackingConfidence?: number;
  /** URL of the `.task` model file. Self-host it for offline use or strict CSP. */
  readonly modelAssetPath?: string;
  /** Folder URL of the MediaPipe WASM files. Self-host for offline use or strict CSP. */
  readonly wasmBaseUrl?: string;
  /** Advanced: how to load `@mediapipe/tasks-vision` (tests, custom bundling). */
  readonly loadModule?: () => Promise<MediaPipeVisionModule>;
}

/** The MediaPipe tracker, with the delegate it actually started on. */
export interface MediaPipeTracker extends HandTracker {
  /** `'GPU'` or `'CPU'` once initialized (CPU after a GPU fallback); otherwise `undefined`. */
  readonly activeDelegate: 'GPU' | 'CPU' | undefined;
}

function mapHandedness(categoryName: string | undefined): Handedness {
  return categoryName?.toLowerCase() === 'left' ? 'left' : 'right';
}

function toLandmarks(points: readonly { x: number; y: number; z: number }[]): Landmark[] {
  return points.map((p) => ({ x: p.x, y: p.y, z: p.z }));
}

/** Converts a MediaPipe result to the library's raw hands. Exported for tests. */
export function toRawHands(result: HandLandmarkerResult): RawHand[] {
  return result.landmarks.map((landmarks, i) => {
    const category = result.handedness[i]?.[0];
    const world = result.worldLandmarks[i];
    return {
      landmarks: toLandmarks(landmarks),
      ...(world && world.length > 0 && { worldLandmarks: toLandmarks(world) }),
      // MediaPipe reports the subject's real hand for an unmirrored camera image, which is
      // exactly what RawHand.handedness means.
      handedness: mapHandedness(category?.categoryName),
      score: category?.score ?? 0,
    };
  });
}

function validateTrackerOptions(options: MediaPipeTrackerOptions): void {
  checkNumber(
    'numHands',
    options.numHands,
    (v) => Number.isInteger(v) && v >= 1,
    'an integer >= 1',
  );
  if (options.delegate !== undefined && options.delegate !== 'GPU' && options.delegate !== 'CPU') {
    throw new HandlerError('invalid-options', `delegate must be 'GPU' or 'CPU'`);
  }
  for (const key of [
    'minHandDetectionConfidence',
    'minHandPresenceConfidence',
    'minTrackingConfidence',
  ] as const) {
    checkNumber(key, options[key], unit, 'in [0, 1]');
  }
}

const defaultLoadModule = (): Promise<MediaPipeVisionModule> => import('@mediapipe/tasks-vision');

/**
 * Creates a {@link HandTracker} backed by MediaPipe `HandLandmarker` (ADR-0003). The
 * `@mediapipe/tasks-vision` package is loaded on `init()`, not at import time.
 *
 * ```ts
 * import { createHandler } from 'hand-gestures';
 * import { createMediaPipeTracker } from 'hand-gestures/mediapipe';
 *
 * const handler = createHandler({ tracker: createMediaPipeTracker() });
 * ```
 */
export function createMediaPipeTracker(options: MediaPipeTrackerOptions = {}): MediaPipeTracker {
  validateTrackerOptions(options);
  const loadModule = options.loadModule ?? defaultLoadModule;
  const preferred = options.delegate ?? 'GPU';
  const cpuFallback = options.cpuFallback ?? true;

  let landmarker: HandLandmarker | undefined;
  let activeDelegate: 'GPU' | 'CPU' | undefined;
  let initializing: Promise<void> | undefined;
  let lastTimestamp = -Infinity;
  /** Bumped by dispose() so a landmarker that finishes loading afterwards is closed. */
  let generation = 0;

  function landmarkerOptions(delegate: 'GPU' | 'CPU'): HandLandmarkerOptions {
    return {
      baseOptions: {
        modelAssetPath: options.modelAssetPath ?? DEFAULT_MODEL_URL,
        delegate,
      },
      runningMode: 'VIDEO',
      numHands: options.numHands ?? 2,
      minHandDetectionConfidence: options.minHandDetectionConfidence ?? 0.5,
      minHandPresenceConfidence: options.minHandPresenceConfidence ?? 0.5,
      minTrackingConfidence: options.minTrackingConfidence ?? 0.5,
    };
  }

  async function create(): Promise<void> {
    const gen = generation;
    let vision: MediaPipeVisionModule;
    try {
      vision = await loadModule();
    } catch (error) {
      throw new HandlerError(
        'model-load-failed',
        'Could not load @mediapipe/tasks-vision. Install it next to hand-gestures: npm install @mediapipe/tasks-vision',
        { cause: error },
      );
    }
    let fileset;
    try {
      fileset = await vision.FilesetResolver.forVisionTasks(
        options.wasmBaseUrl ?? DEFAULT_WASM_BASE_URL,
      );
    } catch (error) {
      throw new HandlerError(
        'model-load-failed',
        `Could not load the MediaPipe WASM files from ${options.wasmBaseUrl ?? DEFAULT_WASM_BASE_URL}. If your app uses a @mediapipe/tasks-vision version other than ${MEDIAPIPE_WASM_VERSION}, set wasmBaseUrl to match it (ADR-0014).`,
        {
          cause: error,
        },
      );
    }
    try {
      landmarker = await vision.HandLandmarker.createFromOptions(
        fileset,
        landmarkerOptions(preferred),
      );
      activeDelegate = preferred;
    } catch (error) {
      if (preferred !== 'GPU' || !cpuFallback) {
        throw new HandlerError('model-load-failed', 'Could not create the hand landmarker', {
          cause: error,
        });
      }
      try {
        landmarker = await vision.HandLandmarker.createFromOptions(
          fileset,
          landmarkerOptions('CPU'),
        );
        activeDelegate = 'CPU';
      } catch (cpuError) {
        throw new HandlerError(
          'model-load-failed',
          'Could not create the hand landmarker (GPU and CPU)',
          { cause: cpuError },
        );
      }
    }
    if (gen !== generation) {
      // dispose() was called while loading.
      landmarker?.close();
      landmarker = undefined;
      activeDelegate = undefined;
    }
  }

  return {
    name: 'mediapipe',
    get activeDelegate() {
      return activeDelegate;
    },
    init() {
      if (landmarker) return Promise.resolve();
      initializing ??= create().finally(() => {
        initializing = undefined;
      });
      return initializing;
    },
    detect(input: TrackerInput): RawHand[] {
      if (!landmarker) {
        throw new HandlerError('invalid-state', 'MediaPipe tracker used before init()');
      }
      if (!input.source) return [];
      // MediaPipe requires strictly increasing timestamps in VIDEO mode.
      const timestamp = input.timestamp > lastTimestamp ? input.timestamp : lastTimestamp + 1;
      lastTimestamp = timestamp;
      return toRawHands(landmarker.detectForVideo(input.source, timestamp));
    },
    dispose() {
      generation++;
      landmarker?.close();
      landmarker = undefined;
      activeDelegate = undefined;
      lastTimestamp = -Infinity;
    },
  };
}
