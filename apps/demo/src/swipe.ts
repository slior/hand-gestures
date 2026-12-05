import { defineRecognizer } from 'hand-gestures';
import type { Hand } from 'hand-gestures';

/** A fast open-palm movement. */
export interface SwipeEvent {
  readonly timestamp: number;
  readonly hand: Hand;
  readonly direction: 'left' | 'right' | 'up' | 'down';
  /** Palm speed in normalized units per second. */
  readonly speed: number;
}

export interface SwipeOptions {
  /** Palm speed (normalized units per second) that counts as a swipe. Default `1.5`. */
  readonly minSpeed?: number;
  /** Quiet time per hand after a swipe, in ms. Default `600`. */
  readonly cooldownMs?: number;
}

/**
 * Example custom recognizer: the library's extension point in about 30 lines. It emits
 * `swipe` when an open hand (3+ fingers extended) moves fast.
 */
export const swipe = defineRecognizer<{ swipe: SwipeEvent }, SwipeOptions | undefined>(
  'swipe',
  (options = {}) => {
    const minSpeed = options.minSpeed ?? 1.5;
    const cooldownMs = options.cooldownMs ?? 600;
    const lastSwipe = new Map<string, number>();
    return {
      update({ frame, left }, emit) {
        for (const hand of left) lastSwipe.delete(hand.id);
        for (const hand of frame.hands) {
          const f = hand.features;
          if (!f) continue;
          const open = Object.values(f.fingers).filter((finger) => finger.extended).length >= 3;
          const { x, y } = f.palmVelocity;
          const speed = Math.hypot(x, y);
          const quiet = frame.timestamp - (lastSwipe.get(hand.id) ?? -Infinity) < cooldownMs;
          if (!open || speed < minSpeed || quiet) continue;
          lastSwipe.set(hand.id, frame.timestamp);
          const direction =
            Math.abs(x) >= Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up';
          emit('swipe', { timestamp: frame.timestamp, hand, direction, speed });
        }
      },
      reset() {
        lastSwipe.clear();
      },
    };
  },
);
