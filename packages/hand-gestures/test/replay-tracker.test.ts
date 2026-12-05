import { describe, expect, it } from 'vitest';
import { Emitter } from '../src/emitter';
import { isHandlerError } from '../src/errors';
import { createReplayTracker, parseFixture } from '../src/testing';
import type { LandmarkFixture } from '../src/testing';
import type { HandFrame, HandlerEventMap, HandTracker } from '../src/types';
import { syntheticHand } from './helpers/synthetic-hand';
import recordedJson from './fixtures/synthetic-two-hands.json';

const right = syntheticHand({ handedness: 'right', wrist: { x: 0.6, y: 0.8 } });
const left = syntheticHand({ handedness: 'left', wrist: { x: 0.3, y: 0.8 } });

const fixture: LandmarkFixture = {
  version: 1,
  description: 'right hand, then both hands, then none',
  frames: [
    { timestamp: 1000, hands: [right] },
    { timestamp: 1033, hands: [right, left] },
    { timestamp: 1066, hands: [] },
  ],
};

describe('createReplayTracker, sequential mode', () => {
  it('returns recorded frames in order, then no hands', async () => {
    const tracker = createReplayTracker(fixture);
    await tracker.init();
    expect(tracker.name).toBe('replay');
    expect(await tracker.detect({ timestamp: 0 })).toEqual([right]);
    expect(await tracker.detect({ timestamp: 0 })).toEqual([right, left]);
    expect(tracker.done).toBe(false);
    expect(await tracker.detect({ timestamp: 0 })).toEqual([]);
    expect(tracker.done).toBe(true);
    expect(await tracker.detect({ timestamp: 0 })).toEqual([]);
  });

  it('loops when asked', async () => {
    const tracker = createReplayTracker(fixture, { loop: true });
    await tracker.init();
    const counts = [];
    for (let i = 0; i < 5; i++) counts.push((await tracker.detect({ timestamp: i })).length);
    expect(counts).toEqual([1, 2, 0, 1, 2]);
    expect(tracker.done).toBe(false);
  });

  it('reset() starts over', async () => {
    const tracker = createReplayTracker(fixture);
    await tracker.init();
    await tracker.detect({ timestamp: 0 });
    expect(tracker.position).toBe(1);
    tracker.reset();
    expect(tracker.position).toBe(0);
    expect(await tracker.detect({ timestamp: 0 })).toEqual([right]);
  });

  it('refuses detect() before init() and after dispose()', async () => {
    const tracker = createReplayTracker(fixture);
    expect(() => tracker.detect({ timestamp: 0 })).toThrow();
    try {
      tracker.detect({ timestamp: 0 });
    } catch (e) {
      expect(isHandlerError(e, 'invalid-state')).toBe(true);
    }
    await tracker.init();
    tracker.dispose();
    expect(() => tracker.detect({ timestamp: 0 })).toThrow();
  });

  it('an empty fixture is done immediately', async () => {
    const tracker = createReplayTracker({ version: 1, frames: [] });
    await tracker.init();
    expect(tracker.done).toBe(true);
    expect(await tracker.detect({ timestamp: 0 })).toEqual([]);
  });
});

describe('createReplayTracker, timestamp mode', () => {
  it('returns the latest frame at or before the elapsed time', async () => {
    const tracker = createReplayTracker(fixture, { mode: 'timestamp' });
    await tracker.init();
    // Live clock starts at 50_000; recording starts at 1000.
    expect((await tracker.detect({ timestamp: 50_000 })).length).toBe(1);
    expect((await tracker.detect({ timestamp: 50_020 })).length).toBe(1);
    expect((await tracker.detect({ timestamp: 50_033 })).length).toBe(2);
    expect((await tracker.detect({ timestamp: 50_060 })).length).toBe(2);
    expect((await tracker.detect({ timestamp: 50_066 })).length).toBe(0);
    expect(tracker.done).toBe(false);
    expect(await tracker.detect({ timestamp: 50_100 })).toEqual([]);
    expect(tracker.done).toBe(true);
  });

  it('loops over the recording duration', async () => {
    const tracker = createReplayTracker(fixture, { mode: 'timestamp', loop: true });
    await tracker.init();
    await tracker.detect({ timestamp: 0 });
    // Duration is 66 ms; with loop the period is 67 ms.
    expect((await tracker.detect({ timestamp: 67 + 40 })).length).toBe(2);
  });
});

describe('replay tracker drives a fake processing loop', () => {
  /**
   * Stand-in for the M2 pipeline: pull frames from a tracker at a fixed rate and emit
   * `frame` events with ids assigned by handedness. Proves the tracker and emitter fit.
   */
  async function runLoop(
    tracker: HandTracker,
    frameCount: number,
    emitter: Emitter<HandlerEventMap>,
  ) {
    await tracker.init();
    try {
      for (let i = 0; i < frameCount; i++) {
        const timestamp = i * 33;
        const raw = await tracker.detect({ timestamp });
        const frame: HandFrame = {
          timestamp,
          hands: raw.map((h) => ({ ...h, id: `hand-${h.handedness}` })),
        };
        emitter.emit('frame', { timestamp, frame });
      }
    } finally {
      tracker.dispose();
    }
  }

  it('emits one frame event per detect, with the recorded hands', async () => {
    const emitter = new Emitter<HandlerEventMap>();
    const frames: HandFrame[] = [];
    emitter.on('frame', (e) => frames.push(e.frame));
    await runLoop(createReplayTracker(fixture), 4, emitter);
    expect(frames.map((f) => f.hands.length)).toEqual([1, 2, 0, 0]);
    expect(frames[1]!.hands.map((h) => h.id)).toEqual(['hand-right', 'hand-left']);
    expect(frames.map((f) => f.timestamp)).toEqual([0, 33, 66, 99]);
  });

  it('replays the checked-in JSON fixture', async () => {
    const recorded = parseFixture(recordedJson as unknown);
    const emitter = new Emitter<HandlerEventMap>();
    const counts: number[] = [];
    emitter.on('frame', (e) => counts.push(e.frame.hands.length));
    await runLoop(createReplayTracker(recorded), recorded.frames.length, emitter);
    expect(counts).toEqual(recorded.frames.map((f) => f.hands.length));
  });
});

describe('parseFixture', () => {
  const valid = JSON.parse(JSON.stringify(fixture)) as Record<string, unknown>;

  it('accepts a valid fixture and round-trips it', () => {
    expect(parseFixture(valid)).toEqual(fixture);
  });

  it('defaults missing z and score', () => {
    const lm = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
    const parsed = parseFixture({
      version: 1,
      frames: [{ timestamp: 1, hands: [{ handedness: 'left', landmarks: lm }] }],
    });
    const hand = parsed.frames[0]!.hands[0]!;
    expect(hand.landmarks[0]).toEqual({ x: 0.5, y: 0.5, z: 0 });
    expect(hand.score).toBe(1);
  });

  it.each([
    ['wrong version', { version: 2, frames: [] }, /version 1/],
    ['missing frames', { version: 1 }, /frames array/],
    ['bad timestamp', { version: 1, frames: [{ timestamp: 'x', hands: [] }] }, /timestamp/],
    [
      'non-increasing timestamps',
      {
        version: 1,
        frames: [
          { timestamp: 5, hands: [] },
          { timestamp: 5, hands: [] },
        ],
      },
      /strictly increase/,
    ],
    [
      'bad handedness',
      { version: 1, frames: [{ timestamp: 1, hands: [{ handedness: 'up', landmarks: [] }] }] },
      /handedness/,
    ],
    [
      'wrong landmark count',
      {
        version: 1,
        frames: [{ timestamp: 1, hands: [{ handedness: 'left', landmarks: [{ x: 0, y: 0 }] }] }],
      },
      /21 landmarks/,
    ],
  ])('rejects %s', (_name, input, message) => {
    expect(() => parseFixture(input)).toThrow(message);
  });
});
