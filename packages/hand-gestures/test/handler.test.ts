// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isHandlerError } from '../src/errors';
import type { HandlerErrorCode } from '../src/errors';
import { createHandler } from '../src/handler';
import type { HandlerOptions } from '../src/handler';
import type { FrameSchedulerFactory, FrameSchedulerOptions } from '../src/scheduler';
import type { HandTracker, RawHand } from '../src/types';
import { gestureRaw } from './helpers/gesture-hands';
import { syntheticHand } from './helpers/synthetic-hand';

/** Scheduler driven by the test: `tick(t)` processes one frame if running. */
function manualScheduler() {
  let options: FrameSchedulerOptions | undefined;
  let running = false;
  const factory: FrameSchedulerFactory = (o) => {
    options = o;
    return {
      get running() {
        return running;
      },
      start() {
        running = true;
      },
      stop() {
        running = false;
      },
    };
  };
  return {
    factory,
    get running() {
      return running;
    },
    async tick(t: number) {
      if (running && options) await options.onFrame(t);
    },
  };
}

/** Tracker that returns whatever `next` holds. */
function fakeTracker(overrides: Partial<HandTracker> = {}) {
  const state = { next: [] as readonly RawHand[] };
  const tracker: HandTracker = {
    name: 'fake',
    init: vi.fn(async () => {}),
    detect: vi.fn(() => state.next),
    dispose: vi.fn(),
    ...overrides,
  };
  return { tracker, state };
}

function videoWithSource(): HTMLVideoElement {
  const video = document.createElement('video');
  video.src = 'https://example.invalid/stream.mp4';
  return video;
}

type SetupOptions = Omit<Partial<HandlerOptions>, 'video'> & {
  /** `null`: no video option, so the handler opens the camera. Default: a video with a source. */
  video?: HandlerOptions['video'] | null;
};

function setup(extra: SetupOptions = {}, trackerOverrides: Partial<HandTracker> = {}) {
  const sched = manualScheduler();
  const { tracker, state } = fakeTracker(trackerOverrides);
  const { video = videoWithSource(), ...rest } = extra;
  const handler = createHandler({
    tracker,
    scheduler: sched.factory,
    smoothing: false,
    handLossGraceMs: 0,
    ...rest,
    ...(video !== null && { video }),
  });
  const events: string[] = [];
  handler.on('statuschange', (e) => events.push(`status:${e.status}`));
  handler.on('handenter', (e) => events.push(`enter:${e.hand.id}`));
  handler.on('handleave', (e) => events.push(`leave:${e.hand.id}`));
  handler.on('error', (e) => events.push(`error:${e.error.code}`));
  return { handler, tracker, state, sched, events };
}

const hand = (x = 0.5) => syntheticHand({ wrist: { x, y: 0.8 } });

async function expectCode(promise: Promise<unknown>, code: HandlerErrorCode) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(isHandlerError(error, code), String(error)).toBe(true);
}

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('createHandler lifecycle', () => {
  it('does nothing until start()', () => {
    const { handler, tracker } = setup();
    expect(handler.status).toBe('idle');
    expect(handler.video).toBeUndefined();
    expect(tracker.init).not.toHaveBeenCalled();
  });

  it('start() loads the tracker and runs; frames emit handenter and frame', async () => {
    const { handler, tracker, state, sched, events } = setup();
    const frames: number[] = [];
    handler.on('frame', (e) => frames.push(e.frame.hands.length));
    await handler.start();
    expect(tracker.init).toHaveBeenCalledTimes(1);
    expect(handler.status).toBe('running');
    expect(handler.video).toBeInstanceOf(HTMLVideoElement);

    state.next = [hand()];
    await sched.tick(0);
    await sched.tick(33);
    state.next = [];
    await sched.tick(66);
    expect(frames).toEqual([1, 1, 0]);
    expect(events).toEqual(['status:starting', 'status:running', 'enter:hand-1', 'leave:hand-1']);
    expect(handler.lastFrame?.timestamp).toBe(66);
    expect(tracker.detect).toHaveBeenCalledWith({ source: handler.video, timestamp: 0 });
  });

  it('start() twice is a no-op while running', async () => {
    const { handler, tracker } = setup();
    await handler.start();
    await handler.start();
    expect(tracker.init).toHaveBeenCalledTimes(1);
  });

  it('stop() ends hands, releases the tracker and can restart', async () => {
    const { handler, tracker, state, sched, events } = setup();
    await handler.start();
    state.next = [hand()];
    await sched.tick(0);
    handler.stop();
    expect(handler.status).toBe('stopped');
    expect(tracker.dispose).toHaveBeenCalledTimes(1);
    expect(handler.video).toBeUndefined();
    expect(handler.lastFrame).toBeUndefined();
    expect(events.slice(-2)).toEqual(['leave:hand-1', 'status:stopped']);

    await handler.start();
    expect(handler.status).toBe('running');
    expect(tracker.init).toHaveBeenCalledTimes(2);
    await sched.tick(100);
    expect(events.at(-1)).toBe('enter:hand-2');
  });

  it('pause() stops processing and resume() continues', async () => {
    const { handler, state, sched } = setup();
    const frames: number[] = [];
    handler.on('frame', (e) => frames.push(e.timestamp));
    await handler.start();
    state.next = [hand()];
    await sched.tick(0);
    handler.pause();
    expect(handler.status).toBe('paused');
    expect(sched.running).toBe(false);
    await sched.tick(33);
    handler.resume();
    expect(handler.status).toBe('running');
    await sched.tick(66);
    expect(frames).toEqual([0, 66]);
  });

  it('start() while paused resumes', async () => {
    const { handler, tracker } = setup();
    await handler.start();
    handler.pause();
    await handler.start();
    expect(handler.status).toBe('running');
    expect(tracker.init).toHaveBeenCalledTimes(1);
  });

  it('dispose() stops, clears listeners and blocks further use', async () => {
    const { handler, tracker, events } = setup();
    await handler.start();
    handler.dispose();
    expect(handler.status).toBe('disposed');
    expect(tracker.dispose).toHaveBeenCalled();
    expect(events.at(-1)).toBe('status:disposed');
    await expectCode(handler.start(), 'invalid-state');
    expect(() => handler.pause()).toThrow();
    handler.dispose(); // idempotent
  });

  it('stop() during start() cancels cleanly', async () => {
    let finishInit!: () => void;
    const { handler, tracker } = setup(
      {},
      { init: vi.fn(() => new Promise<void>((r) => (finishInit = r))) },
    );
    const starting = handler.start();
    expect(handler.status).toBe('starting');
    handler.stop();
    expect(handler.status).toBe('stopped');
    finishInit();
    await starting;
    expect(handler.status).toBe('stopped');
    expect(tracker.dispose).toHaveBeenCalledTimes(1);
  });
});

describe('createHandler gestures', () => {
  function track(handler: ReturnType<typeof setup>['handler'], events: string[]) {
    handler.on('frame', () => events.push('frame'));
    handler.on('posechange', (e) => events.push(`pose:${e.pose}`));
    handler.on('pinchstart', (e) => events.push(`pinchstart:${e.hand.id}`));
    handler.on('pinchend', (e) => events.push(`pinchend:${e.hand.id}:${String(e.cancelled)}`));
  }

  it('emits gesture events between handenter and frame', async () => {
    const { handler, state, sched, events } = setup();
    track(handler, events);
    await handler.start();
    events.length = 0;
    state.next = [gestureRaw({ pinch: 0.1 })];
    await sched.tick(0);
    expect(events).toEqual(['enter:hand-1', 'pose:pinch', 'pinchstart:hand-1', 'frame']);
  });

  it('ends gestures before handleave when a hand leaves or the handler stops', async () => {
    const { handler, state, sched, events } = setup();
    track(handler, events);
    await handler.start();
    state.next = [gestureRaw({ pinch: 0.1 })];
    await sched.tick(0);
    state.next = [];
    events.length = 0;
    await sched.tick(33);
    expect(events).toEqual(['pinchend:hand-1:true', 'leave:hand-1', 'frame']);

    state.next = [gestureRaw({ pinch: 0.1 })];
    await sched.tick(66);
    events.length = 0;
    handler.stop();
    expect(events).toEqual(['pinchend:hand-2:true', 'leave:hand-2', 'status:stopped']);
  });

  it('setGestureOptions ends gestures it turns off', async () => {
    const { handler, state, sched, events } = setup();
    track(handler, events);
    await handler.start();
    state.next = [gestureRaw({ pinch: 0.1 })];
    await sched.tick(0);
    events.length = 0;
    handler.setGestureOptions({ pinch: false });
    expect(events).toEqual(['pinchend:hand-1:true']);
  });

  it('passes gesture options through', async () => {
    const { handler, state, sched, events } = setup({ gestures: { pose: false, pinch: false } });
    track(handler, events);
    await handler.start();
    events.length = 0;
    state.next = [gestureRaw({ pinch: 0.1 })];
    await sched.tick(0);
    expect(events).toEqual(['enter:hand-1', 'frame']);
  });
});

describe('createHandler errors', () => {
  it('a tracker that fails to load rejects start() with model-load-failed', async () => {
    const { handler, events } = setup(
      {},
      { init: vi.fn(async () => Promise.reject(new Error('404'))) },
    );
    await expectCode(handler.start(), 'model-load-failed');
    expect(handler.status).toBe('stopped');
    expect(events).toContain('error:model-load-failed');
  });

  it('a failing frame emits tracker-failed and processing continues', async () => {
    const detect = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error('bad frame');
      })
      .mockReturnValue([hand()]);
    const { handler, sched, events } = setup({}, { detect });
    await handler.start();
    await sched.tick(0);
    await sched.tick(33);
    expect(events).toContain('error:tracker-failed');
    expect(events.at(-1)).toBe('enter:hand-1');
    expect(handler.status).toBe('running');
  });

  it('a throwing listener does not break the loop', async () => {
    const onListenerError = vi.fn();
    const { handler, state, sched } = setup({ onListenerError });
    handler.on('frame', () => {
      throw new Error('app bug');
    });
    const seen: number[] = [];
    handler.on('frame', (e) => seen.push(e.timestamp));
    await handler.start();
    state.next = [hand()];
    await sched.tick(0);
    await sched.tick(33);
    expect(seen).toEqual([0, 33]);
    expect(onListenerError).toHaveBeenCalledTimes(2);
  });
});

describe('createHandler camera', () => {
  function mockGetUserMedia(impl: () => Promise<unknown>) {
    const getUserMedia = vi.fn(impl);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });
    return getUserMedia;
  }

  afterEach(() => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined });
  });

  it('opens the camera when no video source is given and stops it on stop()', async () => {
    const track = { stop: vi.fn() };
    const stream = { getTracks: () => [track] };
    const getUserMedia = mockGetUserMedia(async () => stream);
    const { handler } = setup({ video: null });
    await handler.start();
    expect(getUserMedia).toHaveBeenCalledWith({
      video: expect.objectContaining({ facingMode: 'user' }),
      audio: false,
    });
    expect(handler.video!.srcObject).toBe(stream);
    handler.stop();
    expect(track.stop).toHaveBeenCalled();
  });

  it('attaches the camera to an app-provided empty <video>', async () => {
    const stream = { getTracks: () => [] };
    mockGetUserMedia(async () => stream);
    const el = document.createElement('video');
    const { handler } = setup({ video: el });
    await handler.start();
    expect(handler.video).toBe(el);
    expect(el.srcObject).toBe(stream);
    handler.stop();
    expect(el.srcObject).toBeNull();
  });

  it.each([
    ['NotAllowedError', 'permission-denied'],
    ['NotFoundError', 'no-camera'],
    ['AbortError', 'unsupported'],
  ] as const)('maps %s to %s', async (name, code) => {
    mockGetUserMedia(async () => Promise.reject(Object.assign(new Error(name), { name })));
    const { handler, tracker } = setup({ video: null });
    await expectCode(handler.start(), code);
    expect(handler.status).toBe('stopped');
    // The tracker loaded in parallel and must be released again.
    await Promise.resolve();
    expect(tracker.dispose).toHaveBeenCalled();
  });

  it('reports unsupported without mediaDevices', async () => {
    const { handler } = setup({ video: null });
    await expectCode(handler.start(), 'unsupported');
  });
});

describe('createHandler visibility', () => {
  function setVisibility(state: 'hidden' | 'visible') {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
    document.dispatchEvent(new Event('visibilitychange'));
  }

  afterEach(() => setVisibility('visible'));

  it('pauses while hidden and resumes when visible', async () => {
    const { handler } = setup();
    await handler.start();
    setVisibility('hidden');
    expect(handler.status).toBe('paused');
    setVisibility('visible');
    expect(handler.status).toBe('running');
  });

  it('does not resume a handler the app paused itself', async () => {
    const { handler } = setup();
    await handler.start();
    handler.pause();
    setVisibility('hidden');
    setVisibility('visible');
    expect(handler.status).toBe('paused');
  });

  it('can be turned off', async () => {
    const { handler } = setup({ autoPause: false });
    await handler.start();
    setVisibility('hidden');
    expect(handler.status).toBe('running');
  });
});
