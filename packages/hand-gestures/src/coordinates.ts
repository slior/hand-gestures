import type { Point3 } from './geometry';

/** How the video is fitted into its box, as CSS `object-fit`. */
export type ObjectFit = 'fill' | 'contain' | 'cover' | 'none' | 'scale-down';

/** A width and height in any unit. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** A point in CSS pixels. */
export interface PixelPoint {
  readonly x: number;
  readonly y: number;
}

/** Options for {@link toElement}. */
export interface ToElementOptions {
  /**
   * How the video is fitted into the element. Default: the element's computed `object-fit`
   * when it is a video element, otherwise `'fill'`.
   */
  readonly fit?: ObjectFit;
  /**
   * Size of the video in pixels. Default: `videoWidth`/`videoHeight` when the element is a
   * video element. Needed for `contain`, `cover`, `none` and `scale-down` on other elements.
   */
  readonly source?: Size;
}

/**
 * Maps a normalized point (`0`..`1` of the video frame) into a box of `box` size where the
 * video is drawn with `fit`, centered (CSS default `object-position`). Pure; see
 * {@link toElement} for the DOM version.
 */
export function toBox(
  point: Point3,
  box: Size,
  source: Size | undefined,
  fit: ObjectFit,
): PixelPoint {
  if (fit === 'fill' || !source || source.width <= 0 || source.height <= 0) {
    return { x: point.x * box.width, y: point.y * box.height };
  }
  const contain = Math.min(box.width / source.width, box.height / source.height);
  const cover = Math.max(box.width / source.width, box.height / source.height);
  const scale =
    fit === 'contain'
      ? contain
      : fit === 'cover'
        ? cover
        : fit === 'none'
          ? 1
          : Math.min(1, contain);
  const width = source.width * scale;
  const height = source.height * scale;
  return {
    x: (box.width - width) / 2 + point.x * width,
    y: (box.height - height) / 2 + point.y * height,
  };
}

function isVideo(element: Element): element is HTMLVideoElement {
  return typeof HTMLVideoElement !== 'undefined' && element instanceof HTMLVideoElement;
}

/**
 * Maps a normalized point to CSS pixels relative to `element`'s top-left corner, accounting
 * for `object-fit` cropping or letterboxing (ADR-0007). Pass the video element that shows the
 * camera, or an element laid over it together with `fit` and `source`.
 *
 * ```ts
 * handler.on('pointermove', (e) => {
 *   const { x, y } = toElement(e.position, video);
 *   cursor.style.translate = `${x}px ${y}px`;
 * });
 * ```
 */
export function toElement(
  point: Point3,
  element: Element,
  options: ToElementOptions = {},
): PixelPoint {
  const box = { width: element.clientWidth, height: element.clientHeight };
  const video = isVideo(element) ? element : undefined;
  const source =
    options.source ??
    (video && video.videoWidth > 0
      ? { width: video.videoWidth, height: video.videoHeight }
      : undefined);
  const fit =
    options.fit ?? (video ? ((getComputedStyle(video).objectFit || 'fill') as ObjectFit) : 'fill');
  return toBox(point, box, source, fit);
}
