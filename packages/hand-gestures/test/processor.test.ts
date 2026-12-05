import { describe, expect, it } from 'vitest';
import { LANDMARK } from '../src/geometry';
import { createFrameProcessor } from '../src/pipeline/processor';
import { createReplayTracker, parseFixture } from '../src/testing';
import type { RawHand } from '../src/types';
import recordedJson from './fixtures/synthetic-two-hands.json';
import { syntheticHand } from './helpers/synthetic-hand';

const at = (x: number, handedness: 'left' | 'right' = 'right', y = 0.8): RawHand =>
  syntheticHand({ handedness, wrist: { x, y } });

/** Adds deterministic jitter to every landmark. */
function jitter(hand: RawHand, seed: number, amount: number): RawHand {
  let s = seed;
  const rand = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return (s / 4294967296) * 2 - 1;
  };
  return {
    ...hand,
    landmarks: hand.landmarks.map((p) => ({
      x: p.x + rand() * amount,
      y: p.y + rand() * amount,
      z: p.z,
    })),
  };
}

describe('createFrameProcessor: identity', () => {
  it('assigns ids on entry and keeps them while a hand moves', () => {
    const p = createFrameProcessor({ smoothing: false, mirror: false });
    const r1 = p.process([at(0.3)], 0);
    expect(r1.entered.map((h) => h.id)).toEqual(['hand-1']);
    const ids: string[] = [];
    for (let i = 1; i <= 20; i++) {
      const r = p.process([at(0.3 + i * 0.02)], i * 33);
      expect(r.entered).toEqual([]);
      expect(r.left).toEqual([]);
      ids.push(r.frame.hands[0]!.id);
    }
    expect(new Set(ids)).toEqual(new Set(['hand-1']));
  });

  it('tells two hands apart, even with the same handedness label', () => {
    const p = createFrameProcessor({ smoothing: false, mirror: false });
    p.process([at(0.25), at(0.75)], 0);
    for (let i = 1; i <= 10; i++) {
      const { frame } = p.process([at(0.75 - i * 0.01), at(0.25 + i * 0.01)], i * 33);
      const byId = Object.fromEntries(frame.hands.map((h) => [h.id, h.features!.palmCenter.x]));
      expect(byId['hand-1']).toBeLessThan(0.5);
      expect(byId['hand-2']).toBeGreaterThan(0.5);
    }
  });

  it('bridges short dropouts and reports leave after the grace period', () => {
    const p = createFrameProcessor({ smoothing: false, handLossGraceMs: 100 });
    p.process([at(0.5)], 0);
    const gap = p.process([], 50);
    expect(gap.left).toEqual([]);
    expect(gap.frame.hands).toEqual([]);
    const back = p.process([at(0.51)], 80);
    expect(back.entered).toEqual([]);
    expect(back.frame.hands[0]!.id).toBe('hand-1');

    p.process([], 120);
    const gone = p.process([], 200);
    expect(gone.left.map((h) => h.id)).toEqual(['hand-1']);
    const fresh = p.process([at(0.5)], 230);
    expect(fresh.entered.map((h) => h.id)).toEqual(['hand-2']);
  });

  it('treats a far jump as a new hand', () => {
    const p = createFrameProcessor({ smoothing: false, handLossGraceMs: 0 });
    p.process([at(0.1)], 0);
    const r = p.process([at(0.9)], 33);
    expect(r.entered.map((h) => h.id)).toEqual(['hand-2']);
    expect(r.left.map((h) => h.id)).toEqual(['hand-1']);
  });

  it('keeps handedness through brief label flips', () => {
    const p = createFrameProcessor({ smoothing: false, handednessSwitchFrames: 3 });
    p.process([at(0.5, 'right')], 0);
    const flip = p.process([at(0.5, 'left')], 33);
    expect(flip.frame.hands[0]!.handedness).toBe('right');
    expect(flip.frame.hands[0]!.id).toBe('hand-1');
    p.process([at(0.5, 'right')], 66);
    // Three consecutive frames with the other label switch it.
    p.process([at(0.5, 'left')], 99);
    let last = p.process([at(0.5, 'left')], 132);
    expect(last.frame.hands[0]!.handedness).toBe('right');
    last = p.process([at(0.5, 'left')], 165);
    expect(last.frame.hands[0]!.handedness).toBe('left');
    expect(last.frame.hands[0]!.id).toBe('hand-1');
  });

  it('reset() ends every hand', () => {
    const p = createFrameProcessor();
    p.process([at(0.3), at(0.7)], 0);
    expect(p.trackedCount).toBe(2);
    expect(p.reset().map((h) => h.id)).toEqual(['hand-1', 'hand-2']);
    expect(p.trackedCount).toBe(0);
  });
});

describe('createFrameProcessor: coordinates, smoothing, features', () => {
  it('mirrors x by default', () => {
    const raw = at(0.2);
    const mirrored = createFrameProcessor({ smoothing: false }).process([raw], 0).frame.hands[0]!;
    const plain = createFrameProcessor({ smoothing: false, mirror: false }).process([raw], 0).frame
      .hands[0]!;
    const w = LANDMARK.WRIST;
    expect(plain.landmarks[w]!.x).toBeCloseTo(0.2);
    expect(mirrored.landmarks[w]!.x).toBeCloseTo(0.8);
    expect(mirrored.handedness).toBe(raw.handedness);
  });

  it('smoothing reduces jitter of a still hand', () => {
    const run = (smoothing: false | undefined) => {
      const p = createFrameProcessor(smoothing === false ? { smoothing } : {});
      const xs: number[] = [];
      for (let i = 0; i < 120; i++) {
        const { frame } = p.process([jitter(at(0.5), i + 1, 0.004)], i * 33);
        xs.push(frame.hands[0]!.landmarks[LANDMARK.INDEX_TIP]!.x);
      }
      const tail = xs.slice(20);
      const mean = tail.reduce((a, b) => a + b, 0) / tail.length;
      return tail.reduce((a, b) => a + (b - mean) ** 2, 0) / tail.length;
    };
    expect(run(undefined)).toBeLessThan(run(false) / 4);
  });

  it('adds features and two-hand pair data', () => {
    const p = createFrameProcessor({ smoothing: false, mirror: false });
    const { frame } = p.process([at(0.3, 'left'), at(0.7, 'right')], 0);
    for (const hand of frame.hands) {
      expect(hand.features!.fingers.index.extended).toBe(true);
      expect(hand.features!.handScale).toBeCloseTo(0.15);
    }
    expect(frame.pair!.handIds).toEqual(['hand-1', 'hand-2']);
    expect(frame.pair!.distance).toBeCloseTo(0.4, 1);
    const one = p.process([at(0.3, 'left')], 33);
    expect(one.frame.pair).toBeUndefined();
  });
});

describe('replaying the recorded fixture', () => {
  it('yields stable ids, enter and leave events', async () => {
    const fixture = parseFixture(recordedJson as unknown);
    const tracker = createReplayTracker(fixture);
    await tracker.init();
    const p = createFrameProcessor({ handLossGraceMs: 0 });
    const log: string[] = [];
    const idsPerFrame: string[][] = [];
    for (const { timestamp } of fixture.frames) {
      const { frame, entered, left } = p.process(await tracker.detect({ timestamp }), timestamp);
      entered.forEach((h) => log.push(`enter ${h.id} ${h.handedness}`));
      left.forEach((h) => log.push(`leave ${h.id}`));
      idsPerFrame.push(frame.hands.map((h) => h.id));
    }
    expect(log).toEqual([
      'enter hand-1 right',
      'enter hand-2 left',
      'leave hand-2',
      'leave hand-1',
    ]);
    expect(idsPerFrame).toEqual([
      ['hand-1'],
      ['hand-1', 'hand-2'],
      ['hand-1', 'hand-2'],
      ['hand-1', 'hand-2'],
      ['hand-1'],
      [],
    ]);
  });
});
