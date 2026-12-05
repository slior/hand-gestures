// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { toBox, toElement } from '../src/coordinates';

const p = (x: number, y: number) => ({ x, y, z: 0 });
const box = { width: 400, height: 400 };
const wide = { width: 1280, height: 720 }; // 16:9 video in a square box

describe('toBox', () => {
  it('fill stretches to the box', () => {
    expect(toBox(p(0.25, 0.5), box, wide, 'fill')).toEqual({ x: 100, y: 200 });
  });

  it('contain letterboxes: full width, bars top and bottom', () => {
    // Shown at 400×225, offset 87.5 from the top.
    expect(toBox(p(0, 0), box, wide, 'contain')).toEqual({ x: 0, y: 87.5 });
    expect(toBox(p(1, 1), box, wide, 'contain')).toEqual({ x: 400, y: 312.5 });
  });

  it('cover crops: full height, sides cut off', () => {
    // Shown at ~711×400, offset ~-155.6 on the left.
    const left = toBox(p(0, 0), box, wide, 'cover');
    expect(left.x).toBeCloseTo(-155.56, 1);
    expect(left.y).toBe(0);
    expect(toBox(p(0.5, 0.5), box, wide, 'cover')).toEqual({ x: 200, y: 200 });
  });

  it('none keeps the source size, centered; scale-down only shrinks', () => {
    const small = { width: 200, height: 100 };
    expect(toBox(p(0, 0), box, small, 'none')).toEqual({ x: 100, y: 150 });
    expect(toBox(p(0, 0), box, small, 'scale-down')).toEqual({ x: 100, y: 150 });
    expect(toBox(p(0, 0), box, wide, 'scale-down')).toEqual(toBox(p(0, 0), box, wide, 'contain'));
  });

  it('falls back to fill without a source size', () => {
    expect(toBox(p(0.5, 0.5), box, undefined, 'cover')).toEqual({ x: 200, y: 200 });
  });
});

describe('toElement', () => {
  function sized<T extends HTMLElement>(el: T, width: number, height: number): T {
    Object.defineProperty(el, 'clientWidth', { value: width });
    Object.defineProperty(el, 'clientHeight', { value: height });
    return el;
  }

  it('reads the video size and object-fit from a video element', () => {
    const video = sized(document.createElement('video'), 400, 400);
    Object.defineProperty(video, 'videoWidth', { value: 1280 });
    Object.defineProperty(video, 'videoHeight', { value: 720 });
    video.style.objectFit = 'contain';
    document.body.append(video);
    expect(toElement(p(0, 0), video)).toEqual({ x: 0, y: 87.5 });
    expect(toElement(p(0, 0), video, { fit: 'fill' })).toEqual({ x: 0, y: 0 });
    video.remove();
  });

  it('uses fill for other elements unless told otherwise', () => {
    const div = sized(document.createElement('div'), 400, 400);
    expect(toElement(p(0.5, 0), div)).toEqual({ x: 200, y: 0 });
    expect(toElement(p(0, 0), div, { fit: 'contain', source: wide })).toEqual({ x: 0, y: 87.5 });
  });
});
