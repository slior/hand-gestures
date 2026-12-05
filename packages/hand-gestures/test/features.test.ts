import { describe, expect, it } from 'vitest';
import { FINGERS, LANDMARK } from '../src/geometry';
import type { FingerName } from '../src/geometry';
import {
  computeHandFeatures,
  computeTwoHandFeatures,
  handScale,
  motionHistory,
  palmCenter,
} from '../src/pipeline/features';
import type { Hand, Landmark } from '../src/types';
import { syntheticHand } from './helpers/synthetic-hand';

function extendedFingers(curled: readonly FingerName[]): FingerName[] {
  const { landmarks } = syntheticHand({ curled });
  const { fingers } = computeHandFeatures(landmarks, 0);
  return FINGERS.filter((f) => fingers[f].extended);
}

describe('computeHandFeatures', () => {
  it('open hand: every finger extended, low curl', () => {
    const { landmarks } = syntheticHand();
    const { fingers } = computeHandFeatures(landmarks, 0);
    for (const f of FINGERS) {
      expect(fingers[f].extended, f).toBe(true);
      expect(fingers[f].curl, f).toBeLessThan(0.4);
    }
  });

  it('fist: no finger extended, high curl', () => {
    const { landmarks } = syntheticHand({ curled: [...FINGERS] });
    const { fingers } = computeHandFeatures(landmarks, 0);
    for (const f of FINGERS) expect(fingers[f].extended, f).toBe(false);
    for (const f of FINGERS.slice(1)) expect(fingers[f].curl, f).toBeGreaterThan(0.6);
  });

  it('pointing and two-finger shapes', () => {
    expect(extendedFingers(['thumb', 'middle', 'ring', 'pinky'])).toEqual(['index']);
    expect(extendedFingers(['thumb', 'ring', 'pinky'])).toEqual(['index', 'middle']);
  });

  it('a short, outward thumb counts as extended (not just a far-reaching one)', () => {
    const { landmarks } = syntheticHand();
    const chain = [LANDMARK.THUMB_CMC, LANDMARK.THUMB_MCP, LANDMARK.THUMB_IP, LANDMARK.THUMB_TIP];
    const cmc = landmarks[LANDMARK.THUMB_CMC]!;
    // Halve the thumb's length toward its base: the tip ends up close to the index knuckle.
    const short = landmarks.map((p, i) =>
      chain.includes(i as (typeof chain)[number])
        ? { x: cmc.x + (p.x - cmc.x) * 0.5, y: cmc.y + (p.y - cmc.y) * 0.5, z: p.z }
        : p,
    );
    const thumb = computeHandFeatures(short, 0).fingers.thumb;
    expect(thumb.extended).toBe(true);
    expect(thumb.reach).toBeGreaterThan(1);
    expect(thumb.bend).toBeLessThan(0.2);
  });

  it('exposes bend and reach for every finger', () => {
    const open = computeHandFeatures(syntheticHand().landmarks, 0).fingers;
    const fist = computeHandFeatures(syntheticHand({ curled: [...FINGERS] }).landmarks, 0).fingers;
    for (const f of FINGERS) {
      expect(open[f].reach, f).toBeGreaterThan(1);
      expect(fist[f].reach, f).toBeLessThan(1);
    }
    // The synthetic curled thumb rotates across the palm without bending, so skip it here.
    for (const f of FINGERS.slice(1)) expect(open[f].bend, f).toBeLessThan(fist[f].bend);
  });

  it('works for left and right hands', () => {
    const { landmarks } = syntheticHand({ handedness: 'left', curled: ['ring', 'pinky'] });
    const { fingers } = computeHandFeatures(landmarks, 0);
    expect(FINGERS.filter((f) => fingers[f].extended)).toEqual(['thumb', 'index', 'middle']);
  });

  it('hand scale and pinch distance are relative to hand size', () => {
    for (const size of [0.08, 0.2]) {
      const { landmarks } = syntheticHand({ size });
      expect(handScale(landmarks)).toBeCloseTo(size);
      const open = computeHandFeatures(landmarks, 0).pinchDistance;
      // Move the thumb tip onto the index tip: a pinch.
      const pinched = landmarks.map((p, i) =>
        i === LANDMARK.THUMB_TIP ? { ...landmarks[LANDMARK.INDEX_TIP]! } : p,
      );
      const closed = computeHandFeatures(pinched, 0).pinchDistance;
      expect(open).toBeGreaterThan(0.8);
      expect(closed).toBeLessThan(0.05);
    }
  });

  it('palm center sits between the wrist and the knuckles', () => {
    const { landmarks } = syntheticHand({ wrist: { x: 0.5, y: 0.8 }, size: 0.1 });
    const c = palmCenter(landmarks);
    expect(c.y).toBeLessThan(0.8);
    expect(c.y).toBeGreaterThan(0.7);
  });

  it('velocities come from the previous frame', () => {
    const a = syntheticHand({ wrist: { x: 0.5, y: 0.8 } }).landmarks;
    const b = syntheticHand({ wrist: { x: 0.6, y: 0.8 } }).landmarks;
    const first = computeHandFeatures(a, 1000);
    expect(first.palmVelocity).toEqual({ x: 0, y: 0, z: 0 });
    const second = computeHandFeatures(b, 1100, motionHistory(first, 1000));
    expect(second.palmVelocity.x).toBeCloseTo(1); // 0.1 units in 0.1 s
    expect(second.fingers.index.tipVelocity.x).toBeCloseTo(1);
    expect(second.palmVelocity.y).toBeCloseTo(0);
  });
});

describe('computeTwoHandFeatures', () => {
  const hand = (id: string, x: number): Hand => {
    const landmarks: Landmark[] = [...syntheticHand({ wrist: { x, y: 0.8 } }).landmarks];
    return {
      id,
      handedness: 'right',
      landmarks,
      score: 1,
      features: computeHandFeatures(landmarks, 0),
    };
  };

  it('orders hands left to right and measures distance, angle and midpoint', () => {
    const pair = computeTwoHandFeatures(hand('hand-2', 0.7), hand('hand-1', 0.3))!;
    expect(pair.handIds).toEqual(['hand-1', 'hand-2']);
    expect(pair.distance).toBeCloseTo(0.4);
    expect(pair.angle).toBeCloseTo(0);
    expect(pair.midpoint.x).toBeCloseTo(0.5, 1);
  });

  it('is undefined without features', () => {
    const { features, ...bare } = hand('hand-1', 0.3);
    expect(features).toBeDefined();
    expect(computeTwoHandFeatures(bare, hand('hand-2', 0.7))).toBeUndefined();
  });
});
