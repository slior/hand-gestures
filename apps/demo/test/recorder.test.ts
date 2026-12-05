import { describe, expect, it } from 'vitest';
import type { HandTracker, RawHand } from 'hand-gestures';
import { createRecordingTracker } from '../src/shared/recorder';

const hand = (x: number): RawHand => ({
  landmarks: Array.from({ length: 21 }, () => ({ x: x + 0.1234567, y: 0.5, z: 0 })),
  handedness: 'right',
  score: 0.987654321,
});

function fake(async: boolean): HandTracker {
  let n = 0;
  return {
    name: 'fake',
    init: async () => {},
    dispose: () => {},
    detect: () => {
      const result = [hand(n++ / 10)];
      return async ? Promise.resolve(result) : result;
    },
  };
}

describe('createRecordingTracker', () => {
  it('records only while recording, with timestamps from 0 and rounded values', async () => {
    const t = createRecordingTracker(fake(true));
    await t.detect({ timestamp: 500 });
    t.start();
    await t.detect({ timestamp: 1000 });
    await t.detect({ timestamp: 1033.4 });
    const fixture = t.stop('right hand');
    await t.detect({ timestamp: 1066 });
    expect(fixture.version).toBe(1);
    expect(fixture.description).toBe('right hand');
    expect(fixture.frames.map((f) => f.timestamp)).toEqual([0, 33]);
    expect(fixture.frames[0]?.hands[0]?.score).toBe(0.98765);
    expect(fixture.frames[0]?.hands[0]?.landmarks[0]?.x).toBe(0.22346);
  });

  it('works with synchronous trackers and passes results through unchanged', () => {
    const inner = fake(false);
    const t = createRecordingTracker(inner);
    t.start();
    const result = t.detect({ timestamp: 0 });
    expect(Array.isArray(result)).toBe(true);
    expect(t.frameCount).toBe(1);
    expect(t.name).toBe('fake');
  });
});
