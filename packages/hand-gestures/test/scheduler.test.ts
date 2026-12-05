import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFrameScheduler } from '../src/scheduler';

/** A fake video with requestVideoFrameCallback that we trigger by hand. */
function fakeVideo(readyState = 4) {
  let pending: (() => void) | undefined;
  const video = {
    readyState,
    requestVideoFrameCallback: vi.fn((cb: () => void) => {
      pending = cb;
      return 1;
    }),
    cancelVideoFrameCallback: vi.fn(() => {
      pending = undefined;
    }),
  };
  return {
    video: video as unknown as HTMLVideoElement,
    raw: video,
    /** Delivers one video frame at time `t`. */
    frame(t: number) {
      vi.spyOn(performance, 'now').mockReturnValue(t);
      const cb = pending;
      pending = undefined;
      cb?.();
    },
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => vi.restoreAllMocks());

describe('createFrameScheduler', () => {
  it('calls onFrame per video frame, throttled to maxFps', async () => {
    const v = fakeVideo();
    const onFrame = vi.fn();
    const s = createFrameScheduler({ video: v.video, maxFps: 30, onFrame, onError: vi.fn() });
    s.start();
    expect(s.running).toBe(true);
    for (let t = 0; t <= 200; t += 1000 / 60) {
      v.frame(t);
      await flush();
    }
    // 60 Hz video frames over 200 ms at maxFps 30: about every other frame.
    expect(onFrame.mock.calls.length).toBeGreaterThanOrEqual(6);
    expect(onFrame.mock.calls.length).toBeLessThanOrEqual(7);
    const ts = onFrame.mock.calls.map((c) => c[0] as number);
    for (let i = 1; i < ts.length; i++) expect(ts[i]!).toBeGreaterThan(ts[i - 1]!);
  });

  it('skips frames while the previous one is still processing', async () => {
    const v = fakeVideo();
    let release!: () => void;
    const onFrame = vi.fn(() => new Promise<void>((r) => (release = r)));
    const s = createFrameScheduler({ video: v.video, maxFps: 0, onFrame, onError: vi.fn() });
    s.start();
    v.frame(0);
    await flush();
    v.frame(10);
    v.frame(20);
    await flush();
    expect(onFrame).toHaveBeenCalledTimes(1);
    release();
    await flush();
    v.frame(30);
    await flush();
    expect(onFrame).toHaveBeenCalledTimes(2);
  });

  it('waits until the video has data', async () => {
    const v = fakeVideo(0);
    const onFrame = vi.fn();
    createFrameScheduler({ video: v.video, maxFps: 0, onFrame, onError: vi.fn() }).start();
    v.frame(0);
    await flush();
    expect(onFrame).not.toHaveBeenCalled();
    v.raw.readyState = 2;
    v.frame(10);
    await flush();
    expect(onFrame).toHaveBeenCalledTimes(1);
  });

  it('reports errors from onFrame and keeps going', async () => {
    const v = fakeVideo();
    const onError = vi.fn();
    const onFrame = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue(undefined);
    createFrameScheduler({ video: v.video, maxFps: 0, onFrame, onError }).start();
    v.frame(0);
    await flush();
    v.frame(10);
    await flush();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onFrame).toHaveBeenCalledTimes(2);
  });

  it('stop() cancels the pending callback', async () => {
    const v = fakeVideo();
    const onFrame = vi.fn();
    const s = createFrameScheduler({ video: v.video, maxFps: 0, onFrame, onError: vi.fn() });
    s.start();
    s.stop();
    expect(v.raw.cancelVideoFrameCallback).toHaveBeenCalled();
    v.frame(0);
    await flush();
    expect(onFrame).not.toHaveBeenCalled();
    expect(s.running).toBe(false);
  });
});
