import { describe, expect, it, vi } from 'vitest';
import { Emitter } from '../src/emitter';

interface Events {
  ping: { n: number };
  pong: { s: string };
}

describe('Emitter', () => {
  it('calls listeners with the event, in registration order', () => {
    const emitter = new Emitter<Events>();
    const calls: string[] = [];
    emitter.on('ping', (e) => calls.push(`a${e.n}`));
    emitter.on('ping', (e) => calls.push(`b${e.n}`));
    emitter.emit('ping', { n: 1 });
    expect(calls).toEqual(['a1', 'b1']);
  });

  it('only calls listeners of the emitted type', () => {
    const emitter = new Emitter<Events>();
    const ping = vi.fn();
    const pong = vi.fn();
    emitter.on('ping', ping);
    emitter.on('pong', pong);
    emitter.emit('pong', { s: 'x' });
    expect(ping).not.toHaveBeenCalled();
    expect(pong).toHaveBeenCalledWith({ s: 'x' });
  });

  it('on() returns an idempotent unsubscribe', () => {
    const emitter = new Emitter<Events>();
    const fn = vi.fn();
    const off = emitter.on('ping', fn);
    off();
    off();
    emitter.emit('ping', { n: 1 });
    expect(fn).not.toHaveBeenCalled();
    expect(emitter.listenerCount()).toBe(0);
  });

  it('off() removes every registration of a listener', () => {
    const emitter = new Emitter<Events>();
    const fn = vi.fn();
    emitter.on('ping', fn);
    emitter.on('ping', fn);
    emitter.off('ping', fn);
    emitter.emit('ping', { n: 1 });
    expect(fn).not.toHaveBeenCalled();
  });

  it('unsubscribe removes only its own registration', () => {
    const emitter = new Emitter<Events>();
    const fn = vi.fn();
    const off1 = emitter.on('ping', fn);
    emitter.on('ping', fn);
    off1();
    emitter.emit('ping', { n: 1 });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('once() fires a single time and can be cancelled', () => {
    const emitter = new Emitter<Events>();
    const fn = vi.fn();
    emitter.once('ping', fn);
    emitter.emit('ping', { n: 1 });
    emitter.emit('ping', { n: 2 });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith({ n: 1 });

    const cancelled = vi.fn();
    const off = emitter.once('ping', cancelled);
    off();
    emitter.emit('ping', { n: 3 });
    expect(cancelled).not.toHaveBeenCalled();
  });

  it('once() listener is removed even if it emits recursively', () => {
    const emitter = new Emitter<Events>();
    const fn = vi.fn(() => emitter.emit('ping', { n: 2 }));
    emitter.once('ping', fn);
    emitter.emit('ping', { n: 1 });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('isolates a throwing listener and reports it', () => {
    const onListenerError = vi.fn();
    const emitter = new Emitter<Events>({ onListenerError });
    const after = vi.fn();
    const boom = new Error('boom');
    emitter.on('ping', () => {
      throw boom;
    });
    emitter.on('ping', after);
    emitter.emit('ping', { n: 1 });
    expect(after).toHaveBeenCalledTimes(1);
    expect(onListenerError).toHaveBeenCalledWith(boom, 'ping');
  });

  it('falls back to console.error when no handler and no reportError exist', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const g = globalThis as { reportError?: unknown };
    const saved = g.reportError;
    delete g.reportError;
    try {
      const emitter = new Emitter<Events>();
      emitter.on('ping', () => {
        throw new Error('x');
      });
      emitter.emit('ping', { n: 1 });
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      if (saved !== undefined) g.reportError = saved;
      spy.mockRestore();
    }
  });

  it('changes made during an emit apply from the next emit', () => {
    const emitter = new Emitter<Events>();
    const late = vi.fn();
    const removed = vi.fn();
    emitter.on('ping', () => {
      emitter.on('ping', late);
      emitter.off('ping', removed);
    });
    emitter.on('ping', removed);
    emitter.emit('ping', { n: 1 });
    expect(late).not.toHaveBeenCalled();
    expect(removed).toHaveBeenCalledTimes(1);
    emitter.emit('ping', { n: 2 });
    expect(late).toHaveBeenCalledTimes(1);
    expect(removed).toHaveBeenCalledTimes(1);
  });

  it('counts and clears listeners', () => {
    const emitter = new Emitter<Events>();
    emitter.on('ping', () => {});
    emitter.on('ping', () => {});
    emitter.on('pong', () => {});
    expect(emitter.listenerCount('ping')).toBe(2);
    expect(emitter.listenerCount()).toBe(3);
    emitter.clear('ping');
    expect(emitter.listenerCount('ping')).toBe(0);
    expect(emitter.listenerCount()).toBe(1);
    emitter.clear();
    expect(emitter.listenerCount()).toBe(0);
  });

  it('emitting with no listeners is a no-op', () => {
    const emitter = new Emitter<Events>();
    expect(() => emitter.emit('ping', { n: 1 })).not.toThrow();
  });
});
