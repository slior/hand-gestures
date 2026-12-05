import { describe, expect, it } from 'vitest';
import { createGestureEngine } from '../src/gestures/engine';
import type { GestureEngine } from '../src/gestures/engine';
import type { GestureEmission, GestureEventMap, GestureOptions } from '../src/gestures/types';
import type { Hand } from '../src/types';
import type { GestureHandOptions } from './helpers/gesture-hands';
import { gestureHand } from './helpers/gesture-hands';

const POINT = { curled: ['thumb', 'middle', 'ring', 'pinky'] } as const;
const TWO = { curled: ['thumb', 'ring', 'pinky'] } as const;
const NO_DEADZONE: GestureOptions = { pose: false, zoom: { deadzone: 0 } };

/** Drives an engine with hands described per frame; frames are 33 ms apart. */
function driver(options: GestureOptions = {}) {
  const engine: GestureEngine = createGestureEngine(options);
  let t = 0;
  const last = new Map<string, Hand>();
  return {
    engine,
    get time() {
      return t;
    },
    /** One frame. `hands` maps id → options; `left` lists ids that left this frame. */
    frame(hands: Record<string, GestureHandOptions>, left: readonly string[] = []) {
      t += 33;
      const visible = Object.entries(hands).map(([id, o]) => gestureHand(id, t, o));
      for (const h of visible) last.set(h.id, h);
      const gone = left.map((id) => last.get(id)).filter((h): h is Hand => h !== undefined);
      return engine.update({ timestamp: t, hands: visible }, gone);
    },
    /** Repeats a frame `n` times and returns all emissions. */
    hold(n: number, hands: Record<string, GestureHandOptions>) {
      const out: GestureEmission[] = [];
      for (let i = 0; i < n; i++) out.push(...this.frame(hands));
      return out;
    },
  };
}

const types = (emissions: readonly GestureEmission[]) => emissions.map((e) => e.type);
const without = (emissions: readonly GestureEmission[], type: string) =>
  emissions.filter((e) => e.type !== type);

function find<K extends keyof GestureEventMap>(
  emissions: readonly GestureEmission[],
  type: K,
): GestureEventMap[K] {
  const found = emissions.find((e) => e.type === type);
  if (!found) throw new Error(`no ${type} in ${types(emissions).join(', ')}`);
  return found.event as GestureEventMap[K];
}

describe('gesture engine: pose', () => {
  it('emits posechange for the first pose and for stable changes', () => {
    const d = driver();
    expect(find(d.frame({ a: {} }), 'posechange').pose).toBe('open');
    const fist = { curled: ['thumb', 'index', 'middle', 'ring', 'pinky'] } as const;
    const changes = d.hold(5, { a: fist }).filter((e) => e.type === 'posechange');
    expect(changes).toHaveLength(1);
    expect(changes[0]?.event).toMatchObject({ pose: 'fist', previous: 'open' });
  });

  it('pose: false silences posechange', () => {
    const d = driver({ pose: false });
    expect(types(d.hold(3, { a: {} }))).toEqual([]);
  });
});

describe('gesture engine: pinch', () => {
  it('start, move, end and tap for a short still pinch', () => {
    const d = driver({ pose: false });
    d.frame({ a: {} });
    const start = d.frame({ a: { pinch: 0.1 } });
    expect(types(start)).toEqual(['pinchstart']);
    const s = find(start, 'pinchstart');
    expect(s.hand.id).toBe('a');
    expect(s.strength).toBeCloseTo(0.75);
    expect(types(d.frame({ a: { pinch: 0.1 } }))).toEqual(['pinchmove']);
    const end = d.frame({ a: {} });
    expect(types(end)).toEqual(['pinchend', 'pinchtap']);
    expect(find(end, 'pinchend')).toMatchObject({ cancelled: false, duration: 66 });
    expect(find(end, 'pinchtap').position).toEqual(s.position);
  });

  it('a long or moving pinch is not a tap', () => {
    const d = driver({ pose: false });
    d.frame({ a: {} });
    d.hold(12, { a: { pinch: 0.1 } }); // ~400 ms
    expect(types(d.frame({ a: {} }))).toEqual(['pinchend']);

    d.frame({ a: { pinch: 0.1 } });
    const moves = d.frame({ a: { pinch: 0.1, wrist: { x: 0.6, y: 0.8 } } });
    expect(find(moves, 'pinchmove').delta.x).toBeCloseTo(0.1);
    expect(types(d.frame({ a: {} }))).toEqual(['pinchend']);
  });

  it('near miss: a distance between enter and exit never starts a pinch', () => {
    const d = driver({ pose: false });
    expect(types(d.hold(10, { a: { pinch: 0.3 } }))).toEqual([]);
  });

  it('jitter between the thresholds does not end an active pinch', () => {
    const d = driver({ pose: false });
    d.frame({ a: { pinch: 0.1 } });
    const out: GestureEmission[] = [];
    for (const p of [0.3, 0.38, 0.26, 0.35, 0.39, 0.2]) out.push(...d.frame({ a: { pinch: p } }));
    expect(new Set(types(out))).toEqual(new Set(['pinchmove']));
  });

  it('hand loss mid-pinch emits pinchend cancelled and no tap', () => {
    const d = driver({ pose: false });
    d.frame({ a: { pinch: 0.1 } });
    // Missing within the grace period: no events.
    expect(d.frame({})).toEqual([]);
    const out = d.frame({}, ['a']);
    expect(types(out)).toEqual(['pinchend']);
    expect(find(out, 'pinchend').cancelled).toBe(true);
  });

  it('pinch: false silences pinch events but still blocks the pointer', () => {
    const d = driver({ pose: false, pinch: false });
    d.hold(4, { a: POINT });
    expect(types(d.hold(3, { a: { ...POINT, pinch: 0.1 } }))).toEqual(['pointerend']);
  });
});

describe('gesture engine: pointer and two-finger', () => {
  it('pointer starts once the point pose is stable and follows the index tip', () => {
    const d = driver({ pose: false });
    expect(types(d.frame({ a: POINT }))).toEqual(['pointerstart']); // first pose is immediate
    const move = d.frame({ a: { ...POINT, wrist: { x: 0.52, y: 0.8 } } });
    expect(find(move, 'pointermove').delta.x).toBeCloseTo(0.02);
    // The pointer keeps moving until the open pose is stable (80 ms), then ends.
    const end = d.hold(4, { a: {} });
    expect(types(end)).toEqual(['pointermove', 'pointermove', 'pointermove', 'pointerend']);
    expect(find(end, 'pointerend').cancelled).toBe(false);
  });

  it('pinch beats pointer on the same hand, ends first', () => {
    const d = driver({ pose: false });
    d.hold(2, { a: POINT });
    expect(types(d.frame({ a: { ...POINT, pinch: 0.1 } }))).toEqual(['pointerend', 'pinchstart']);
  });

  it('two-finger reports both tips, center and spread', () => {
    const d = driver({ pose: false });
    const out = d.frame({ a: TWO });
    expect(types(out)).toEqual(['twofingerstart']);
    const e = find(out, 'twofingerstart');
    expect(e.positions).toHaveLength(2);
    expect(e.spread).toBeGreaterThan(0.1);
    expect(e.center.x).toBeCloseTo((e.positions[0].x + e.positions[1].x) / 2);
    expect(types(d.frame({ a: TWO }))).toEqual(['twofingermove']);
  });

  it('hand loss ends pointer and two-finger as cancelled', () => {
    const d = driver({ pose: false });
    d.frame({ a: POINT, b: { ...TWO, handedness: 'left', wrist: { x: 0.2, y: 0.8 } } });
    const out = d.frame({}, ['a', 'b']);
    expect(types(out).sort()).toEqual(['pointerend', 'twofingerend']);
    for (const e of out) expect((e.event as { cancelled: boolean }).cancelled).toBe(true);
  });

  it('pointer: false and twoFinger: false turn them off', () => {
    const d = driver({ pose: false, pointer: false, twoFinger: false });
    expect(d.hold(3, { a: POINT, b: { ...TWO, wrist: { x: 0.2, y: 0.8 } } })).toEqual([]);
  });
});

describe('gesture engine: zoom', () => {
  const left = (x: number, pinch?: number): GestureHandOptions => ({
    handedness: 'left',
    wrist: { x, y: 0.8 },
    ...(pinch !== undefined && { pinch }),
  });
  const right = (x: number, pinch?: number, y = 0.8): GestureHandOptions => ({
    handedness: 'right',
    wrist: { x, y },
    ...(pinch !== undefined && { pinch }),
  });

  it('two pinching hands zoom: scale, rotation, pan relative to the start', () => {
    const d = driver(NO_DEADZONE);
    const start = d.frame({ l: left(0.3, 0.1), r: right(0.7, 0.1) });
    expect(types(start)).toEqual(['zoomstart']);
    const s = find(start, 'zoomstart');
    expect(s.hands.map((h) => h.id)).toEqual(['l', 'r']);
    expect(s.scale).toBe(1);

    // Spread apart symmetrically: scale grows, center stays.
    const wider = find(d.frame({ l: left(0.2, 0.1), r: right(0.8, 0.1) }), 'zoom');
    expect(wider.scale).toBeGreaterThan(1.2);
    expect(wider.pan.x).toBeCloseTo(0);
    expect(wider.rotation).toBeCloseTo(0, 1);

    // Raise the right hand: the line turns counterclockwise on screen, a negative angle
    // because image y points down.
    const tilted = find(d.frame({ l: left(0.2, 0.1), r: right(0.8, 0.1, 0.6) }), 'zoom');
    expect(tilted.rotation).toBeLessThan(-0.1);
    expect(tilted.pan.y).toBeLessThan(0);

    const end = d.frame({ l: left(0.2), r: right(0.8, 0.1, 0.6) });
    expect(types(end)).toEqual(['zoomend']);
    expect(find(end, 'zoomend').cancelled).toBe(false);
  });

  it('a one-hand pinch that becomes a zoom is cancelled first', () => {
    const d = driver(NO_DEADZONE);
    d.frame({ l: left(0.3, 0.1), r: right(0.7) });
    const out = d.frame({ l: left(0.3, 0.1), r: right(0.7, 0.1) });
    expect(types(out)).toEqual(['pinchend', 'zoomstart']);
    expect(find(out, 'pinchend').cancelled).toBe(true);
  });

  it('zoom suppresses one-hand pinch until the hand releases', () => {
    const d = driver(NO_DEADZONE);
    d.frame({ l: left(0.3, 0.1), r: right(0.7, 0.1) });
    expect(types(d.frame({ l: left(0.3, 0.1), r: right(0.7) }))).toEqual(['zoomend']);
    // Left still pinching: no pinchstart until it releases and pinches again.
    expect(d.hold(3, { l: left(0.3, 0.1), r: right(0.7) })).toEqual([]);
    d.frame({ l: left(0.3), r: right(0.7) });
    expect(types(d.frame({ l: left(0.3, 0.1), r: right(0.7) }))).toEqual(['pinchstart']);
  });

  it('holds through a brief dropout and cancels when a hand leaves', () => {
    const d = driver(NO_DEADZONE);
    d.frame({ l: left(0.3, 0.1), r: right(0.7, 0.1) });
    expect(d.frame({ l: left(0.3, 0.1) })).toEqual([]);
    expect(types(d.frame({ l: left(0.3, 0.1), r: right(0.7, 0.1) }))).toEqual(['zoom']);
    const out = d.frame({ l: left(0.3, 0.1) }, ['r']);
    expect(types(out)).toEqual(['zoomend']);
    expect(find(out, 'zoomend').cancelled).toBe(true);
    // The remaining hand is still pinching but must release first.
    expect(d.frame({ l: left(0.3, 0.1) })).toEqual([]);
  });

  it('waits for movement past the dead zone, measuring from the pinch start', () => {
    const d = driver({ pose: false, zoom: { deadzone: 0.05 } });
    expect(d.hold(5, { l: left(0.3, 0.1), r: right(0.7, 0.1) })).toEqual([]);
    expect(d.frame({ l: left(0.27, 0.1), r: right(0.73, 0.1) })).toEqual([]); // 0.03 < 0.05
    const start = d.frame({ l: left(0.24, 0.1), r: right(0.76, 0.1) });
    expect(types(start)).toEqual(['zoomstart']);
    expect(find(start, 'zoomstart').scale).toBeGreaterThan(1.1);
    expect(types(d.frame({ l: left(0.24, 0.1), r: right(0.76, 0.1) }))).toEqual(['zoom']);
  });

  it('a two-hand pinch released inside the dead zone emits nothing', () => {
    const d = driver({ pose: false });
    d.hold(3, { l: left(0.3, 0.1), r: right(0.7, 0.1) });
    expect(d.frame({ l: left(0.3), r: right(0.7) })).toEqual([]);
    expect(d.frame({}, ['l', 'r'])).toEqual([]);
  });

  it('zoom: false leaves both hands pinching on their own', () => {
    const d = driver({ pose: false, zoom: false });
    const out = d.frame({ l: left(0.3, 0.1), r: right(0.7, 0.1) });
    expect(types(out)).toEqual(['pinchstart', 'pinchstart']);
  });
});

describe('gesture engine: reset', () => {
  it('ends every active gesture as cancelled and forgets the hands', () => {
    const d = driver({ pose: false });
    d.frame({ a: POINT, b: { pinch: 0.1, handedness: 'left', wrist: { x: 0.2, y: 0.8 } } });
    const out = d.engine.reset(d.time + 5);
    expect(types(out).sort()).toEqual(['pinchend', 'pointerend']);
    for (const e of out) expect((e.event as { cancelled: boolean }).cancelled).toBe(true);
    expect(d.engine.reset(d.time + 10)).toEqual([]);
    // Hands seen again start fresh.
    expect(types(without(d.frame({ a: POINT }), 'posechange'))).toEqual(['pointerstart']);
  });
});

describe('gesture engine: configure', () => {
  it('new pinch thresholds apply from the next frame', () => {
    const d = driver({ pose: false });
    expect(d.frame({ a: { pinch: 0.3 } })).toEqual([]);
    expect(d.engine.configure({ pose: false, pinch: { enter: 0.35, exit: 0.5 } }, d.time)).toEqual(
      [],
    );
    expect(types(d.frame({ a: { pinch: 0.3 } }))).toEqual(['pinchstart']);
    // 0.45 is now between the thresholds: still pinching.
    expect(types(d.frame({ a: { pinch: 0.45 } }))).toEqual(['pinchmove']);
  });

  it('turning gestures off ends them as cancelled', () => {
    const d = driver({ pose: false });
    d.frame({ a: POINT, b: { pinch: 0.1, handedness: 'left', wrist: { x: 0.2, y: 0.8 } } });
    const out = d.engine.configure({ pose: false, pointer: false, pinch: false }, d.time + 1);
    expect(types(out).sort()).toEqual(['pinchend', 'pointerend']);
    for (const e of out) expect((e.event as { cancelled: boolean }).cancelled).toBe(true);
    expect(d.hold(2, { a: POINT, b: { pinch: 0.1, wrist: { x: 0.2, y: 0.8 } } })).toEqual([]);
  });

  it('turning zoom off mid-zoom ends it and blocks the pinches until release', () => {
    const d = driver(NO_DEADZONE);
    const l = { handedness: 'left', wrist: { x: 0.3, y: 0.8 }, pinch: 0.1 } as const;
    const r = { handedness: 'right', wrist: { x: 0.7, y: 0.8 }, pinch: 0.1 } as const;
    d.frame({ l, r });
    const out = d.engine.configure({ pose: false, zoom: false }, d.time + 1);
    expect(types(out)).toEqual(['zoomend']);
    expect(d.frame({ l, r })).toEqual([]);
  });
});
