// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDebugOverlay } from '../src/debug';
import { Emitter } from '../src/emitter';
import type { Handler } from '../src/handler';
import type { HandlerEventMap } from '../src/types';
import { gestureHand } from './helpers/gesture-hands';

/** Records 2D context calls. */
function fakeContext(canvas: HTMLCanvasElement) {
  const calls: string[] = [];
  const ctx = new Proxy({ canvas } as Record<string | symbol, unknown>, {
    get(target, key) {
      if (key in target) return target[key];
      return (...args: unknown[]) => {
        calls.push(`${String(key)}${key === 'fillText' ? `:${String(args[0])}` : ''}`);
      };
    },
    set(target, key, value) {
      target[key] = value;
      return true;
    },
  });
  vi.spyOn(canvas, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  return calls;
}

function fakeHandler() {
  const emitter = new Emitter<HandlerEventMap>();
  const handler = {
    video: undefined,
    on: (type: keyof HandlerEventMap, fn: never) => emitter.on(type, fn),
  } as unknown as Handler;
  return { emitter, handler };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('createDebugOverlay', () => {
  it('draws hands with labels and active gestures on every frame', () => {
    const canvas = document.createElement('canvas');
    const calls = fakeContext(canvas);
    const { emitter, handler } = fakeHandler();
    createDebugOverlay(handler, canvas);

    const hand = gestureHand('hand-1', 0, { pinch: 0.1 });
    emitter.emit('posechange', { timestamp: 0, hand, pose: 'pinch', previous: undefined });
    emitter.emit('pinchstart', {
      timestamp: 0,
      hand,
      position: { x: 0.5, y: 0.5, z: 0 },
      delta: { x: 0, y: 0, z: 0 },
      strength: 0.8,
    });
    emitter.emit('frame', { timestamp: 0, frame: { timestamp: 0, hands: [hand] } });

    expect(calls).toContain('clearRect');
    expect(calls).toContain('fillText:hand-1 right · pinch');
    // 21 landmark dots + 1 pinch dot.
    expect(calls.filter((c) => c === 'arc')).toHaveLength(22);
  });

  it('dispose removes its listeners and clears the canvas', () => {
    const canvas = document.createElement('canvas');
    const calls = fakeContext(canvas);
    const { emitter, handler } = fakeHandler();
    const overlay = createDebugOverlay(handler, canvas);
    expect(emitter.listenerCount()).toBeGreaterThan(10);
    overlay.dispose();
    expect(emitter.listenerCount()).toBe(0);
    expect(calls).toEqual(['clearRect']);
  });

  it('accepts a handler extended with custom recognizers', () => {
    type Extended = Handler<HandlerEventMap & { custom: { timestamp: number } }>;
    const canvas = document.createElement('canvas');
    fakeContext(canvas);
    const { handler } = fakeHandler();
    const extended = handler as unknown as Extended;
    createDebugOverlay(extended, canvas).dispose();
  });
});
