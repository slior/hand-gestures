import { HandlerError } from './errors';
import type { GestureOptions } from './gestures/types';
import type { SmoothingOptions } from './pipeline/one-euro';
import type { FrameProcessorOptions } from './pipeline/processor';

/** A number test. */
export type Check = (value: number) => boolean;

export const finite: Check = (v) => Number.isFinite(v);
export const positive: Check = (v) => finite(v) && v > 0;
export const nonNegative: Check = (v) => finite(v) && v >= 0;
export const unit: Check = (v) => finite(v) && v >= 0 && v <= 1;

/**
 * Throws `invalid-options` unless `value` is `undefined` or a number passing `check`.
 * `rule` completes the sentence "must be ...".
 */
export function checkNumber(name: string, value: unknown, check: Check, rule: string): void {
  if (value === undefined) return;
  if (typeof value !== 'number' || !check(value)) {
    throw new HandlerError('invalid-options', `${name} must be ${rule}, got ${String(value)}`);
  }
}

function checkInteger(name: string, value: unknown, min: number): void {
  checkNumber(name, value, (v) => Number.isInteger(v) && v >= min, `an integer >= ${min}`);
}

function checkFlag(name: string, value: unknown): void {
  if (value !== undefined && typeof value !== 'boolean') {
    throw new HandlerError('invalid-options', `${name} must be a boolean, got ${String(value)}`);
  }
}

/** Throws `invalid-options` unless `value` is `undefined`, `false` or (when allowed) a boolean or object. */
function checkSection(name: string, value: unknown, booleanAllowed: boolean): value is object {
  if (value === undefined || value === false) return false;
  if (value === true && booleanAllowed) return false;
  if (typeof value !== 'object' || value === null) {
    const expected = booleanAllowed ? 'a boolean or an object' : 'false or an object';
    throw new HandlerError('invalid-options', `${name} must be ${expected}, got ${String(value)}`);
  }
  return true;
}

/** Validates {@link SmoothingOptions}. */
export function validateSmoothing(smoothing: SmoothingOptions | false | undefined): void {
  if (!checkSection('smoothing', smoothing, false)) return;
  const s = smoothing as SmoothingOptions;
  checkNumber('smoothing.minCutoff', s.minCutoff, positive, '> 0');
  checkNumber('smoothing.beta', s.beta, nonNegative, '>= 0');
  checkNumber('smoothing.derivativeCutoff', s.derivativeCutoff, positive, '> 0');
}

/** Validates {@link FrameProcessorOptions}. */
export function validateProcessorOptions(options: FrameProcessorOptions): void {
  validateSmoothing(options.smoothing);
  checkNumber('handLossGraceMs', options.handLossGraceMs, nonNegative, '>= 0');
  checkNumber('maxMatchDistance', options.maxMatchDistance, positive, '> 0');
  checkInteger('handednessSwitchFrames', options.handednessSwitchFrames, 1);
}

/**
 * Validates {@link GestureOptions}. Pinch thresholds are checked after applying defaults, so
 * `{ enter: 0.5 }` alone fails (above the default `exit` of `0.4`).
 */
export function validateGestureOptions(options: GestureOptions | undefined): void {
  if (options === undefined) return;
  if (typeof options !== 'object' || options === null) {
    throw new HandlerError('invalid-options', 'gestures must be an object');
  }
  if (checkSection('gestures.pose', options.pose, false)) {
    checkNumber('gestures.pose.stableMs', options.pose?.stableMs, nonNegative, '>= 0');
  }
  if (checkSection('gestures.pinch', options.pinch, false) && options.pinch) {
    const p = options.pinch;
    checkNumber('gestures.pinch.enter', p.enter, positive, '> 0');
    checkNumber('gestures.pinch.exit', p.exit, positive, '> 0');
    const enter = p.enter ?? 0.25;
    const exit = p.exit ?? 0.4;
    if (enter > exit) {
      throw new HandlerError(
        'invalid-options',
        `gestures.pinch.enter (${enter}) must be <= gestures.pinch.exit (${exit})`,
      );
    }
    checkNumber('gestures.pinch.minDurationMs', p.minDurationMs, nonNegative, '>= 0');
    checkNumber('gestures.pinch.tapMaxMs', p.tapMaxMs, nonNegative, '>= 0');
    checkNumber('gestures.pinch.tapMaxMovement', p.tapMaxMovement, nonNegative, '>= 0');
  }
  checkFlag('gestures.pointer', options.pointer);
  checkFlag('gestures.twoFinger', options.twoFinger);
  if (checkSection('gestures.zoom', options.zoom, true) && typeof options.zoom === 'object') {
    checkNumber('gestures.zoom.deadzone', options.zoom.deadzone, nonNegative, '>= 0');
  }
  if (checkSection('gestures.fingers', options.fingers, false) && options.fingers) {
    checkNumber(
      'gestures.fingers.extendedCurl',
      options.fingers.extendedCurl,
      (v) => v > 0 && v <= 1,
      'in (0, 1]',
    );
    checkNumber(
      'gestures.fingers.thumbMaxBend',
      options.fingers.thumbMaxBend,
      (v) => v > 0 && v <= Math.PI,
      'in (0, π] radians',
    );
  }
}

/** Merges gesture option updates: sections given as objects are merged field by field. */
export function mergeGestureOptions(
  current: GestureOptions,
  update: GestureOptions,
): GestureOptions {
  const merged: Record<string, unknown> = { ...current };
  for (const [key, value] of Object.entries(update) as [keyof GestureOptions, unknown][]) {
    if (value === undefined) continue;
    const previous = current[key];
    merged[key] =
      typeof value === 'object' && value !== null && typeof previous === 'object'
        ? { ...previous, ...value }
        : value;
  }
  return merged as GestureOptions;
}
