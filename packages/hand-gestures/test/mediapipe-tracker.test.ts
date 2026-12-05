import { describe, expect, it, vi } from 'vitest';
import { isHandlerError } from '../src/errors';
import type { HandlerErrorCode } from '../src/errors';
import { DEFAULT_MODEL_URL, DEFAULT_WASM_BASE_URL, createMediaPipeTracker } from '../src/mediapipe';
import type { MediaPipeVisionModule } from '../src/mediapipe';
import type { FrameSource, RawHand } from '../src/types';

const point = (i: number) => ({ x: i / 100, y: 0.5, z: -0.01, visibility: 0 });
const landmarks21 = Array.from({ length: 21 }, (_, i) => point(i));

function result(hands: { name: string; score: number }[]) {
  return {
    landmarks: hands.map(() => landmarks21),
    worldLandmarks: hands.map(() => landmarks21),
    handedness: hands.map((h) => [
      { categoryName: h.name, displayName: h.name, score: h.score, index: 0 },
    ]),
    handednesses: [],
  };
}

/** A fake @mediapipe/tasks-vision module. */
function fakeVision(opts: { gpuFails?: boolean; cpuFails?: boolean; wasmFails?: boolean } = {}) {
  const landmarker = {
    detectForVideo: vi.fn<(source: unknown, timestamp: number) => ReturnType<typeof result>>(() =>
      result([{ name: 'Left', score: 0.9 }]),
    ),
    close: vi.fn(),
  };
  const fileset = { wasmLoaderPath: 'x', wasmBinaryPath: 'y' };
  const createFromOptions = vi.fn(
    async (_fileset: unknown, o: { baseOptions: { delegate: string } }) => {
      if (o.baseOptions.delegate === 'GPU' && opts.gpuFails) throw new Error('no webgl');
      if (o.baseOptions.delegate === 'CPU' && opts.cpuFails) throw new Error('no wasm');
      return landmarker;
    },
  );
  const forVisionTasks = vi.fn(async () => {
    if (opts.wasmFails) throw new Error('404');
    return fileset;
  });
  const module = {
    FilesetResolver: { forVisionTasks },
    HandLandmarker: { createFromOptions },
  } as unknown as MediaPipeVisionModule;
  return { module, landmarker, createFromOptions, forVisionTasks };
}

const source = {} as FrameSource;

async function expectCode(promise: Promise<unknown>, code: HandlerErrorCode) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(isHandlerError(error, code), String(error)).toBe(true);
}

describe('createMediaPipeTracker', () => {
  it('loads lazily with sensible defaults', async () => {
    const v = fakeVision();
    const loadModule = vi.fn(async () => v.module);
    const tracker = createMediaPipeTracker({ loadModule });
    expect(loadModule).not.toHaveBeenCalled();
    expect(tracker.name).toBe('mediapipe');
    await tracker.init();
    expect(v.forVisionTasks).toHaveBeenCalledWith(DEFAULT_WASM_BASE_URL);
    expect(v.createFromOptions).toHaveBeenCalledWith(expect.anything(), {
      baseOptions: { modelAssetPath: DEFAULT_MODEL_URL, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    expect(tracker.activeDelegate).toBe('GPU');
  });

  it('passes custom options and asset URLs', async () => {
    const v = fakeVision();
    const tracker = createMediaPipeTracker({
      loadModule: async () => v.module,
      numHands: 1,
      delegate: 'CPU',
      minTrackingConfidence: 0.7,
      modelAssetPath: '/models/hand.task',
      wasmBaseUrl: '/mediapipe/wasm',
    });
    await tracker.init();
    expect(v.forVisionTasks).toHaveBeenCalledWith('/mediapipe/wasm');
    expect(v.createFromOptions.mock.calls[0]![1]).toMatchObject({
      baseOptions: { modelAssetPath: '/models/hand.task', delegate: 'CPU' },
      numHands: 1,
      minTrackingConfidence: 0.7,
    });
  });

  it('init() is idempotent and shares an in-flight load', async () => {
    const v = fakeVision();
    const tracker = createMediaPipeTracker({ loadModule: async () => v.module });
    await Promise.all([tracker.init(), tracker.init()]);
    await tracker.init();
    expect(v.createFromOptions).toHaveBeenCalledTimes(1);
  });

  it('falls back to CPU when the GPU delegate fails', async () => {
    const v = fakeVision({ gpuFails: true });
    const tracker = createMediaPipeTracker({ loadModule: async () => v.module });
    await tracker.init();
    expect(v.createFromOptions).toHaveBeenCalledTimes(2);
    expect(tracker.activeDelegate).toBe('CPU');
  });

  it('can refuse the CPU fallback', async () => {
    const v = fakeVision({ gpuFails: true });
    const tracker = createMediaPipeTracker({
      loadModule: async () => v.module,
      cpuFallback: false,
    });
    await expectCode(tracker.init(), 'model-load-failed');
  });

  it.each([
    ['the module is missing', { loadModule: async () => Promise.reject(new Error('nope')) }],
    ['WASM fails to load', { wasmFails: true }],
    ['both delegates fail', { gpuFails: true, cpuFails: true }],
  ])('reports model-load-failed when %s', async (_name, setup) => {
    const v = fakeVision(setup as { wasmFails?: boolean });
    const loadModule =
      'loadModule' in setup
        ? (setup.loadModule as () => Promise<MediaPipeVisionModule>)
        : async () => v.module;
    await expectCode(createMediaPipeTracker({ loadModule }).init(), 'model-load-failed');
  });

  it('maps results to raw hands', async () => {
    const v = fakeVision();
    v.landmarker.detectForVideo.mockReturnValue(
      result([
        { name: 'Left', score: 0.9 },
        { name: 'Right', score: 0.8 },
      ]),
    );
    const tracker = createMediaPipeTracker({ loadModule: async () => v.module });
    await tracker.init();
    const hands = tracker.detect({ source, timestamp: 10 }) as RawHand[];
    expect(hands).toHaveLength(2);
    expect(hands[0]).toMatchObject({ handedness: 'left', score: 0.9 });
    expect(hands[1]).toMatchObject({ handedness: 'right', score: 0.8 });
    const first = hands[0]!.landmarks;
    expect(first).toHaveLength(21);
    expect(first[3]).toEqual({ x: 0.03, y: 0.5, z: -0.01 }); // visibility dropped
    expect(v.landmarker.detectForVideo).toHaveBeenCalledWith(source, 10);
  });

  it('keeps timestamps strictly increasing and skips frames without a source', async () => {
    const v = fakeVision();
    const tracker = createMediaPipeTracker({ loadModule: async () => v.module });
    await tracker.init();
    tracker.detect({ source, timestamp: 100 });
    tracker.detect({ source, timestamp: 100 });
    tracker.detect({ source, timestamp: 50 });
    expect(v.landmarker.detectForVideo.mock.calls.map((c) => c[1])).toEqual([100, 101, 102]);
    expect(tracker.detect({ timestamp: 200 })).toEqual([]);
  });

  it('detect() before init() throws invalid-state', () => {
    const tracker = createMediaPipeTracker({ loadModule: async () => fakeVision().module });
    try {
      tracker.detect({ source, timestamp: 0 });
      expect.unreachable();
    } catch (e) {
      expect(isHandlerError(e, 'invalid-state')).toBe(true);
    }
  });

  it('dispose() closes the landmarker and allows re-init', async () => {
    const v = fakeVision();
    const tracker = createMediaPipeTracker({ loadModule: async () => v.module });
    await tracker.init();
    tracker.dispose();
    expect(v.landmarker.close).toHaveBeenCalledTimes(1);
    expect(tracker.activeDelegate).toBeUndefined();
    await tracker.init();
    expect(v.createFromOptions).toHaveBeenCalledTimes(2);
  });

  it('dispose() during init() closes the late landmarker', async () => {
    const v = fakeVision();
    const tracker = createMediaPipeTracker({ loadModule: async () => v.module });
    const loading = tracker.init();
    tracker.dispose();
    await loading;
    expect(v.landmarker.close).toHaveBeenCalledTimes(1);
    expect(() => tracker.detect({ source, timestamp: 0 })).toThrow();
  });
});
