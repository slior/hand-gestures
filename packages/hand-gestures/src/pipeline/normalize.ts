import type { Landmark, Landmarks, RawHand } from '../types';

/**
 * Converts tracker coordinates to library coordinates (ADR-0007). With `mirror`, `x` is
 * flipped so the result matches a mirrored (selfie) preview. Handedness is not touched: the
 * tracker already reports the user's real hand.
 */
export function toLibraryCoordinates(raw: RawHand, mirror: boolean): RawHand {
  if (!mirror) return raw;
  const flip = (points: Landmarks): Landmark[] =>
    points.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z }));
  // World landmarks are hand-centered meters: mirroring negates x.
  const flipWorld = (points: Landmarks): Landmark[] =>
    points.map((p) => ({ x: -p.x, y: p.y, z: p.z }));
  return {
    ...raw,
    landmarks: flip(raw.landmarks),
    ...(raw.worldLandmarks && { worldLandmarks: flipWorld(raw.worldLandmarks) }),
  };
}
