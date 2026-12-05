import { describe, expect, it } from 'vitest';
import { LowHysteresis } from '../src/gestures/hysteresis';
import { classifyPose, PoseStabilizer } from '../src/gestures/pose';
import type { Pose } from '../src/gestures/types';
import type { GestureHandOptions } from './helpers/gesture-hands';
import { gestureHand } from './helpers/gesture-hands';

function poseOf(options: GestureHandOptions, pinching = false): Pose {
  const hand = gestureHand('h', 0, options);
  if (!hand.features) throw new Error('no features');
  return classifyPose(hand.features, hand.landmarks, pinching);
}

describe('LowHysteresis', () => {
  it('turns on below enter and off above exit', () => {
    const h = new LowHysteresis(0.25, 0.4);
    expect(h.update(0.5, 0)).toBe(false);
    expect(h.update(0.2, 1)).toBe(true);
    expect(h.update(0.45, 2)).toBe(false);
  });

  it('does not flicker while the value jitters between the thresholds', () => {
    const h = new LowHysteresis(0.25, 0.4);
    const offJitter = [0.26, 0.3, 0.39, 0.27, 0.35];
    for (const [t, v] of offJitter.entries()) expect(h.update(v, t)).toBe(false);
    h.update(0.1, 10);
    const onJitter = [0.24, 0.3, 0.39, 0.26, 0.4];
    for (const [t, v] of onJitter.entries()) expect(h.update(v, 11 + t)).toBe(true);
  });

  it('honors minDurationMs and restarts the wait when the value rises', () => {
    const h = new LowHysteresis(0.25, 0.4, 50);
    expect(h.update(0.1, 0)).toBe(false);
    expect(h.update(0.1, 30)).toBe(false);
    expect(h.update(0.3, 40)).toBe(false);
    expect(h.update(0.1, 60)).toBe(false);
    expect(h.update(0.1, 110)).toBe(true);
  });

  it('rejects enter above exit', () => {
    expect(() => new LowHysteresis(0.5, 0.4)).toThrow(RangeError);
  });
});

describe('classifyPose', () => {
  it('recognizes the v1 shapes', () => {
    expect(poseOf({})).toBe('open');
    expect(poseOf({ curled: ['thumb', 'index', 'middle', 'ring', 'pinky'] })).toBe('fist');
    expect(poseOf({ curled: ['thumb', 'middle', 'ring', 'pinky'] })).toBe('point');
    expect(poseOf({ curled: ['thumb', 'ring', 'pinky'] })).toBe('two-finger');
    expect(poseOf({ curled: ['index', 'middle', 'ring', 'pinky'], thumbUp: true })).toBe(
      'thumbs-up',
    );
  });

  it('reports pinch whenever the pinch hysteresis is on', () => {
    expect(poseOf({}, true)).toBe('pinch');
  });

  it('near misses are unknown', () => {
    // Sideways thumb with a fist is not a thumbs-up.
    expect(poseOf({ curled: ['index', 'middle', 'ring', 'pinky'] })).toBe('unknown');
    // Index and pinky ("rock") is not a v1 pose.
    expect(poseOf({ curled: ['thumb', 'middle', 'ring'] })).toBe('unknown');
  });
});

describe('PoseStabilizer', () => {
  it('reports the first pose at once and later changes after stableMs', () => {
    const s = new PoseStabilizer(80);
    expect(s.update('open', 0)).toEqual({ pose: 'open', previous: undefined });
    expect(s.update('fist', 10)).toBeUndefined();
    expect(s.update('fist', 50)).toBeUndefined();
    expect(s.update('fist', 90)).toEqual({ pose: 'fist', previous: 'open' });
    expect(s.pose).toBe('fist');
  });

  it('ignores brief flickers', () => {
    const s = new PoseStabilizer(80);
    s.update('open', 0);
    for (let t = 10; t < 300; t += 20) {
      expect(s.update(t % 40 === 10 ? 'unknown' : 'open', t)).toBeUndefined();
    }
    expect(s.pose).toBe('open');
  });
});
