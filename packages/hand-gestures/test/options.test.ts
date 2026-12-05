// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { isHandlerError } from '../src/errors';
import { createHandler } from '../src/handler';
import type { HandlerOptions } from '../src/handler';
import { createMediaPipeTracker } from '../src/mediapipe';
import type { MediaPipeTrackerOptions } from '../src/mediapipe';
import { mergeGestureOptions } from '../src/options';
import { computeHandFeatures } from '../src/pipeline/features';
import type { HandTracker } from '../src/types';
import { syntheticHand } from './helpers/synthetic-hand';

const tracker: HandTracker = { name: 'fake', init: async () => {}, detect: () => [], dispose() {} };

function invalid(fn: () => unknown, message: RegExp): void {
  let error: unknown;
  try {
    fn();
  } catch (e) {
    error = e;
  }
  expect(isHandlerError(error, 'invalid-options'), String(error)).toBe(true);
  expect(String(error)).toMatch(message);
}

describe('createHandler option validation', () => {
  const bad: [Partial<HandlerOptions>, RegExp][] = [
    [{ maxFps: 0 }, /maxFps must be > 0/],
    [{ handLossGraceMs: -1 }, /handLossGraceMs/],
    [{ handednessSwitchFrames: 1.5 }, /handednessSwitchFrames must be an integer/],
    [{ smoothing: { minCutoff: 0 } }, /smoothing.minCutoff/],
    [{ gestures: { pinch: { enter: 0.5 } } }, /enter \(0.5\) must be <= .*exit \(0.4\)/],
    [{ gestures: { pinch: { exit: Number.NaN } } }, /gestures.pinch.exit/],
    [{ gestures: { pose: { stableMs: -5 } } }, /stableMs/],
    [{ gestures: { zoom: { deadzone: -0.1 } } }, /deadzone/],
    [{ gestures: { fingers: { extendedCurl: 1.5 } } }, /extendedCurl must be in \(0, 1\]/],
    [{ gestures: { fingers: { thumbMaxBend: 4 } } }, /thumbMaxBend/],
    [{ gestures: { pointer: 'yes' as unknown as boolean } }, /pointer must be a boolean/],
  ];
  for (const [options, message] of bad) {
    it(`rejects ${JSON.stringify(options)}`, () => {
      invalid(() => createHandler({ tracker, ...options }), message);
    });
  }

  it('rejects a missing tracker', () => {
    invalid(() => createHandler({} as HandlerOptions), /needs a tracker/);
  });

  it('accepts valid options', () => {
    expect(() =>
      createHandler({
        tracker,
        maxFps: 15,
        smoothing: false,
        gestures: {
          pinch: { enter: 0.3, exit: 0.5 },
          zoom: true,
          fingers: { extendedCurl: 0.5, thumbMaxBend: 1.2 },
        },
      }),
    ).not.toThrow();
  });
});

describe('createMediaPipeTracker option validation', () => {
  const bad: [MediaPipeTrackerOptions, RegExp][] = [
    [{ numHands: 0 }, /numHands/],
    [{ minTrackingConfidence: 1.5 }, /minTrackingConfidence must be in \[0, 1\]/],
    [{ delegate: 'TPU' as 'GPU' }, /delegate/],
  ];
  for (const [options, message] of bad) {
    it(`rejects ${JSON.stringify(options)}`, () => {
      invalid(() => createMediaPipeTracker(options), message);
    });
  }
});

describe('setGestureOptions', () => {
  it('merges sections field by field and replaces flags', () => {
    expect(
      mergeGestureOptions(
        { pinch: { enter: 0.2, exit: 0.5 }, zoom: false },
        { pinch: { exit: 0.6 }, zoom: { deadzone: 0.05 }, pointer: false },
      ),
    ).toEqual({ pinch: { enter: 0.2, exit: 0.6 }, zoom: { deadzone: 0.05 }, pointer: false });
  });

  it('validates the merged result and keeps the old options on error', () => {
    const handler = createHandler({ tracker, gestures: { pinch: { enter: 0.2, exit: 0.3 } } });
    invalid(() => handler.setGestureOptions({ pinch: { enter: 0.35 } }), /enter \(0.35\)/);
    expect(handler.gestureOptions).toEqual({ pinch: { enter: 0.2, exit: 0.3 } });
    handler.setGestureOptions({ pinch: { exit: 0.5 } });
    expect(handler.gestureOptions).toEqual({ pinch: { enter: 0.2, exit: 0.5 } });
  });

  it('throws after dispose', () => {
    const handler = createHandler({ tracker });
    handler.dispose();
    expect(() => handler.setGestureOptions({})).toThrow(/after dispose/);
  });
});

describe('finger thresholds', () => {
  it('extendedCurl decides when a bent finger still counts as extended', () => {
    // Bend the index finger part way: curled at the tip only.
    const { landmarks } = syntheticHand();
    const bent = [...landmarks];
    const dip = bent[7]!;
    bent[8] = { x: dip.x + 0.03, y: dip.y + 0.02, z: -0.02 };
    const curl = computeHandFeatures(bent, 0).fingers.index.curl;
    expect(curl).toBeGreaterThan(0.2);
    expect(
      computeHandFeatures(bent, 0, undefined, { extendedCurl: curl - 0.05 }).fingers.index.extended,
    ).toBe(false);
    expect(
      computeHandFeatures(bent, 0, undefined, { extendedCurl: curl + 0.05 }).fingers.index.extended,
    ).toBe(true);
  });

  it('setGestureOptions passes finger thresholds to the pipeline', () => {
    const spy = vi.fn();
    const handler = createHandler({ tracker });
    handler.on('error', spy);
    handler.setGestureOptions({ fingers: { thumbMaxBend: 1.4 } });
    expect(handler.gestureOptions.fingers).toEqual({ thumbMaxBend: 1.4 });
    expect(spy).not.toHaveBeenCalled();
  });
});
