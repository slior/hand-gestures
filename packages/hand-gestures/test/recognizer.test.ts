// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { createHandler } from '../src/handler';
import { defineRecognizer } from '../src/recognizer';
import type { FrameSchedulerFactory, FrameSchedulerOptions } from '../src/scheduler';
import type { Hand, HandTracker, RawHand } from '../src/types';
import { gestureRaw } from './helpers/gesture-hands';

interface CountEvents {
  count: { timestamp: number; hands: number };
  countend: { timestamp: number; hand: Hand };
}

/** Counts hands every frame; reports hands that left and a final event on reset. */
const counter = defineRecognizer<CountEvents, { min?: number } | undefined>(
  'counter',
  (options = {}) => {
    const min = options.min ?? 0;
    const seen = new Map<string, Hand>();
    return {
      update({ frame, left }, emit) {
        for (const hand of left) {
          seen.delete(hand.id);
          emit('countend', { timestamp: frame.timestamp, hand });
        }
        for (const hand of frame.hands) seen.set(hand.id, hand);
        if (frame.hands.length >= min) {
          emit('count', { timestamp: frame.timestamp, hands: frame.hands.length });
        }
      },
      reset(timestamp, emit) {
        for (const hand of seen.values()) emit('countend', { timestamp, hand });
        seen.clear();
      },
    };
  },
);

function setup() {
  let options: FrameSchedulerOptions | undefined;
  const scheduler: FrameSchedulerFactory = (o) => {
    options = o;
    return { running: true, start() {}, stop() {} };
  };
  const state = { next: [] as readonly RawHand[] };
  const tracker: HandTracker = {
    name: 'fake',
    init: async () => {},
    detect: () => state.next,
    dispose: () => {},
  };
  const video = document.createElement('video');
  video.src = 'https://example.invalid/stream.mp4';
  const base = createHandler({
    tracker,
    video,
    scheduler,
    smoothing: false,
    handLossGraceMs: 0,
    gestures: { pose: false },
  });
  const tick = async (t: number) => options?.onFrame(t);
  return { base, state, tick };
}

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('defineRecognizer', () => {
  it('creates independent instances with their own options and state', () => {
    const a = counter();
    const b = counter({ min: 2 });
    expect(a.name).toBe('counter');
    const emitted: string[] = [];
    const frame = { timestamp: 1, hands: [] };
    a.update({ frame, left: [] }, (type) => emitted.push(`a:${type}`));
    b.update({ frame, left: [] }, (type) => emitted.push(`b:${type}`));
    expect(emitted).toEqual(['a:count']);
  });

  it('options are optional only when the options type allows undefined', () => {
    const required = defineRecognizer<CountEvents, { min: number }>('r', () => ({
      update() {},
    }));
    expectTypeOf(required).parameter(0).toEqualTypeOf<{ min: number }>();
    const none = defineRecognizer<CountEvents>('n', () => ({ update() {} }));
    expect(none().reset).toBeUndefined();
  });
});

describe('handler.use', () => {
  it('types and emits custom events after the built-in gestures, before handleave', async () => {
    const { base, state, tick } = setup();
    const handler = base.use(counter());
    expect(handler).toBe(base);
    const events: string[] = [];
    handler.on('count', (e) => {
      expectTypeOf(e.hands).toBeNumber();
      events.push(`count:${e.hands}`);
    });
    handler.on('countend', (e) => events.push(`countend:${e.hand.id}`));
    handler.on('pinchstart', () => events.push('pinchstart'));
    handler.on('pinchend', () => events.push('pinchend'));
    handler.on('handleave', () => events.push('leave'));
    handler.on('frame', () => events.push('frame'));
    await handler.start();

    state.next = [gestureRaw({ pinch: 0.1 })];
    await tick(0);
    state.next = [];
    await tick(33);
    expect(events).toEqual([
      'pinchstart',
      'count:1',
      'frame',
      'pinchend',
      'countend:hand-1',
      'count:0',
      'leave',
      'frame',
    ]);
  });

  it('resets custom recognizers on stop, before handleave', async () => {
    const { base, state, tick } = setup();
    const handler = base.use(counter());
    const events: string[] = [];
    handler.on('countend', (e) => events.push(`countend:${e.hand.id}`));
    handler.on('handleave', (e) => events.push(`leave:${e.hand.id}`));
    await handler.start();
    state.next = [gestureRaw()];
    await tick(0);
    handler.stop();
    expect(events).toEqual(['countend:hand-1', 'leave:hand-1']);
  });

  it('a throwing recognizer is reported and the others keep running', async () => {
    const broken = defineRecognizer<{ never: object }>('broken', () => ({
      update() {
        throw new Error('boom');
      },
    }));
    const { base, state, tick } = setup();
    const handler = base.use(broken()).use(counter());
    const events: string[] = [];
    handler.on('error', (e) => events.push(`${e.error.code}:${e.error.message}`));
    handler.on('count', () => events.push('count'));
    await handler.start();
    state.next = [];
    await tick(0);
    await tick(33);
    expect(events).toEqual([
      'recognizer-failed:Recognizer "broken" failed',
      'count',
      'recognizer-failed:Recognizer "broken" failed',
      'count',
    ]);
  });

  it('adding the same instance twice runs it once; use() after dispose throws', async () => {
    const { base, tick } = setup();
    const instance = counter();
    const handler = base.use(instance).use(instance);
    const counts: number[] = [];
    handler.on('count', (e) => counts.push(e.hands));
    await handler.start();
    await tick(0);
    expect(counts).toEqual([0]);
    handler.dispose();
    expect(() => handler.use(counter())).toThrow(/after dispose/);
  });
});
