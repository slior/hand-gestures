import type { Hand, HandFrame } from './types';

/** What a recognizer sees on every processed frame. */
export interface RecognizerInput {
  /** The frame: hands in view, smoothed, with features. */
  readonly frame: HandFrame;
  /**
   * Hands that disappeared in this frame (missing longer than the grace period), as last seen.
   * End their active gestures here: losing a hand always ends its gestures (ADR-0005).
   */
  readonly left: readonly Hand[];
}

/** Emits one of the recognizer's own events. */
export type Emit<Events extends object> = <K extends keyof Events & string>(
  type: K,
  event: Events[K],
) => void;

/** The hooks a recognizer implements. Keep state in the closure that returns them. */
export interface RecognizerHooks<Events extends object> {
  /** Called once per processed frame, after the built-in gestures. */
  update(input: RecognizerInput, emit: Emit<Events>): void;
  /**
   * Called when the handler stops: end active gestures (usually with `cancelled: true`) and
   * forget all hands. `timestamp` is the stop time.
   */
  reset?(timestamp: number, emit: Emit<Events>): void;
}

/**
 * A recognizer instance, ready for `handler.use()`. Create one with the factory that
 * {@link defineRecognizer} returns; each instance keeps its own state, so use one instance
 * per handler.
 */
export interface Recognizer<Events extends object> extends RecognizerHooks<Events> {
  /** Name for error messages. */
  readonly name: string;
  /** Type-only marker that carries the event map; always `undefined` at runtime. */
  readonly events?: Events;
}

/** Creates recognizer instances, optionally with options. */
export type RecognizerFactory<Events extends object, Options> = undefined extends Options
  ? (options?: Options) => Recognizer<Events>
  : (options: Options) => Recognizer<Events>;

/**
 * Defines a custom gesture recognizer (ADR-0005). `setup` runs once per instance and returns
 * the hooks; state lives in its closure. Name the event map so `handler.use()` can type the
 * new events.
 *
 * ```ts
 * interface WaveEvents { wave: { timestamp: number; hand: Hand } }
 * const wave = defineRecognizer<WaveEvents, { minSpeed?: number }>('wave', (options = {}) => {
 *   const minSpeed = options.minSpeed ?? 1.5;
 *   return {
 *     update({ frame }, emit) {
 *       for (const hand of frame.hands) {
 *         if (Math.abs(hand.features?.palmVelocity.x ?? 0) > minSpeed) {
 *           emit('wave', { timestamp: frame.timestamp, hand });
 *         }
 *       }
 *     },
 *   };
 * });
 * const handler = createHandler({ tracker }).use(wave({ minSpeed: 2 }));
 * handler.on('wave', (e) => console.log('wave', e.hand.id));
 * ```
 */
export function defineRecognizer<Events extends object, Options = undefined>(
  name: string,
  setup: (options: Options) => RecognizerHooks<Events>,
): RecognizerFactory<Events, Options> {
  const factory = (options: Options): Recognizer<Events> => {
    const hooks = setup(options);
    const recognizer: Recognizer<Events> = {
      name,
      update: (input, emit) => hooks.update(input, emit),
    };
    const reset = hooks.reset?.bind(hooks);
    return reset ? { ...recognizer, reset } : recognizer;
  };
  return factory as RecognizerFactory<Events, Options>;
}
