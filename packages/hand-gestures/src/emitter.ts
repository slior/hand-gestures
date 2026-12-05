/** Listener for one event type. */
export type Listener<T> = (event: T) => void;

/** Removes the listener it was returned for. Safe to call more than once. */
export type Unsubscribe = () => void;

/** Called when a listener throws. */
export type ListenerErrorHandler<Events> = (error: unknown, type: keyof Events) => void;

/** Options for {@link Emitter}. */
export interface EmitterOptions<Events> {
  /**
   * Called when a listener throws. The other listeners still run. Defaults to the
   * environment's `reportError` (shows up like an uncaught error) or `console.error`.
   */
  readonly onListenerError?: ListenerErrorHandler<Events>;
}

interface Entry {
  readonly fn: Listener<never>;
  readonly once: boolean;
}

function defaultErrorHandler(error: unknown): void {
  const report = (globalThis as { reportError?: (e: unknown) => void }).reportError;
  if (typeof report === 'function') report(error);
  else console.error(error);
}

/**
 * Small, dependency-free, fully typed event emitter (ADR-0006).
 *
 * ```ts
 * const emitter = new Emitter<{ ping: { n: number } }>();
 * const off = emitter.on('ping', (e) => console.log(e.n));
 * emitter.emit('ping', { n: 1 });
 * off();
 * ```
 *
 * Listeners run synchronously in registration order. A listener added or removed during an
 * emit takes effect from the next emit. A throwing listener is reported and never stops the
 * others.
 */
export class Emitter<Events extends object> {
  readonly #listeners = new Map<keyof Events, Entry[]>();
  readonly #onListenerError: ListenerErrorHandler<Events>;

  constructor(options: EmitterOptions<Events> = {}) {
    this.#onListenerError = options.onListenerError ?? defaultErrorHandler;
  }

  /** Adds a listener. Returns a function that removes it. */
  on<K extends keyof Events>(type: K, listener: Listener<Events[K]>): Unsubscribe {
    return this.#add(type, listener, false);
  }

  /** Adds a listener that is removed after its first call. Returns a function that removes it. */
  once<K extends keyof Events>(type: K, listener: Listener<Events[K]>): Unsubscribe {
    return this.#add(type, listener, true);
  }

  /** Removes every registration of `listener` for `type`. */
  off<K extends keyof Events>(type: K, listener: Listener<Events[K]>): void {
    const entries = this.#listeners.get(type);
    if (!entries) return;
    const kept = entries.filter((e) => e.fn !== listener);
    if (kept.length === 0) this.#listeners.delete(type);
    else this.#listeners.set(type, kept);
  }

  /** Calls every listener of `type` with `event`. */
  emit<K extends keyof Events>(type: K, event: Events[K]): void {
    const entries = this.#listeners.get(type);
    if (!entries) return;
    // Snapshot so listeners can add/remove listeners safely while we iterate.
    for (const entry of [...entries]) {
      if (entry.once) this.#remove(type, entry);
      try {
        (entry.fn as Listener<Events[K]>)(event);
      } catch (error) {
        this.#onListenerError(error, type);
      }
    }
  }

  /** Number of listeners for `type`, or for all types when omitted. */
  listenerCount(type?: keyof Events): number {
    if (type !== undefined) return this.#listeners.get(type)?.length ?? 0;
    let n = 0;
    for (const entries of this.#listeners.values()) n += entries.length;
    return n;
  }

  /** Removes all listeners of `type`, or all listeners when omitted. */
  clear(type?: keyof Events): void {
    if (type === undefined) this.#listeners.clear();
    else this.#listeners.delete(type);
  }

  #add<K extends keyof Events>(type: K, listener: Listener<Events[K]>, once: boolean): Unsubscribe {
    const entry: Entry = { fn: listener as Listener<never>, once };
    const entries = this.#listeners.get(type);
    if (entries) entries.push(entry);
    else this.#listeners.set(type, [entry]);
    return () => this.#remove(type, entry);
  }

  #remove(type: keyof Events, entry: Entry): void {
    const entries = this.#listeners.get(type);
    if (!entries) return;
    const i = entries.indexOf(entry);
    if (i === -1) return;
    entries.splice(i, 1);
    if (entries.length === 0) this.#listeners.delete(type);
  }
}
