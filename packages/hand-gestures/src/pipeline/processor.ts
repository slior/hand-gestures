import { distance2D } from '../geometry';
import type { Handedness, Hand, HandFrame, Landmark, RawHand } from '../types';
import type { FingerOptions, MotionHistory } from './features';
import { computeHandFeatures, computeTwoHandFeatures, motionHistory, palmCenter } from './features';
import { toLibraryCoordinates } from './normalize';
import type { SmoothingOptions } from './one-euro';
import { OneEuroFilter } from './one-euro';

/** Options for {@link createFrameProcessor}. */
export interface FrameProcessorOptions {
  /** Mirror `x` for a selfie view (ADR-0007). Default `true`. */
  readonly mirror?: boolean;
  /** One Euro smoothing of landmarks, or `false` to disable. Default: on with defaults. */
  readonly smoothing?: SmoothingOptions | false;
  /**
   * How long (ms) a hand may be missing before it counts as gone (`handleave`). Bridges
   * single dropped frames. Default `150`.
   */
  readonly handLossGraceMs?: number;
  /**
   * Advanced: largest palm movement between frames (normalized units) that still counts as
   * the same hand. Default `0.25`.
   */
  readonly maxMatchDistance?: number;
  /**
   * Advanced: frames a hand must be reported with the other handedness before its label
   * switches. Trackers occasionally flip labels for a frame or two. Default `5`.
   */
  readonly handednessSwitchFrames?: number;
}

/** Result of processing one tracker frame. */
export interface ProcessedFrame {
  /** Hands in view, smoothed, with features. */
  readonly frame: HandFrame;
  /** Hands that appeared in this frame. */
  readonly entered: readonly Hand[];
  /** Hands that disappeared (missing longer than the grace period), as last seen. */
  readonly left: readonly Hand[];
}

/** Turns raw tracker output into stable, smoothed hands with features (M2 pipeline). */
export interface FrameProcessor {
  /** Processes one frame. Timestamps (ms) must increase. */
  process(rawHands: readonly RawHand[], timestamp: number): ProcessedFrame;
  /** Changes the finger thresholds from the next frame on. */
  setFingerOptions(options: FingerOptions): void;
  /** Ends every tracked hand (e.g. on stop). Returns them as last seen. */
  reset(): readonly Hand[];
  /** Hands currently tracked, including ones within the grace period. */
  readonly trackedCount: number;
}

interface Track {
  readonly id: string;
  handedness: Handedness;
  otherLabelFrames: number;
  lastSeen: number;
  palm: Landmark;
  filters: OneEuroFilter[] | undefined;
  history: MotionHistory | undefined;
  hand: Hand | undefined;
}

const LABEL_MISMATCH_COST = 0.1;

/** Creates a stateful {@link FrameProcessor}. Pure logic; no DOM needed. */
export function createFrameProcessor(
  options: FrameProcessorOptions = {},
  fingerOptions: FingerOptions = {},
): FrameProcessor {
  let fingers = fingerOptions;
  const mirror = options.mirror ?? true;
  const smoothing = options.smoothing === false ? undefined : (options.smoothing ?? {});
  const grace = options.handLossGraceMs ?? 150;
  const maxMatch = options.maxMatchDistance ?? 0.25;
  const switchFrames = options.handednessSwitchFrames ?? 5;

  let tracks: Track[] = [];
  let nextId = 1;

  function smooth(track: Track, landmarks: readonly Landmark[], t: number): Landmark[] {
    if (!smoothing) return landmarks.map((p) => ({ ...p }));
    track.filters ??= Array.from(
      { length: landmarks.length * 3 },
      () => new OneEuroFilter(smoothing),
    );
    const filters = track.filters;
    return landmarks.map((p, i) => ({
      x: filters[i * 3]!.filter(p.x, t),
      y: filters[i * 3 + 1]!.filter(p.y, t),
      z: filters[i * 3 + 2]!.filter(p.z, t),
    }));
  }

  function updateHandedness(track: Track, label: Handedness): void {
    if (label === track.handedness) {
      track.otherLabelFrames = 0;
    } else if (++track.otherLabelFrames >= switchFrames) {
      track.handedness = label;
      track.otherLabelFrames = 0;
    }
  }

  function process(rawHands: readonly RawHand[], timestamp: number): ProcessedFrame {
    const observations = rawHands.map((raw) => {
      const hand = toLibraryCoordinates(raw, mirror);
      return { raw: hand, palm: palmCenter(hand.landmarks) };
    });

    // Greedy matching by palm distance (plus a small cost for a handedness mismatch).
    const pairs: { track: Track; obs: number; cost: number }[] = [];
    for (const track of tracks) {
      observations.forEach((o, i) => {
        const d = distance2D(track.palm, o.palm);
        if (d <= maxMatch) {
          const cost = d + (o.raw.handedness === track.handedness ? 0 : LABEL_MISMATCH_COST);
          pairs.push({ track, obs: i, cost });
        }
      });
    }
    pairs.sort((a, b) => a.cost - b.cost);
    const assigned = new Map<number, Track>();
    const matchedTracks = new Set<Track>();
    for (const { track, obs } of pairs) {
      if (assigned.has(obs) || matchedTracks.has(track)) continue;
      assigned.set(obs, track);
      matchedTracks.add(track);
    }

    const entered: Hand[] = [];
    const visible: Hand[] = [];
    observations.forEach((o, i) => {
      let track = assigned.get(i);
      if (!track) {
        track = {
          id: `hand-${nextId++}`,
          handedness: o.raw.handedness,
          otherLabelFrames: 0,
          lastSeen: timestamp,
          palm: o.palm,
          filters: undefined,
          history: undefined,
          hand: undefined,
        };
        tracks.push(track);
      } else {
        updateHandedness(track, o.raw.handedness);
      }
      const isNew = track.hand === undefined;
      const landmarks = smooth(track, o.raw.landmarks, timestamp);
      const features = computeHandFeatures(landmarks, timestamp, track.history, fingers);
      const hand: Hand = {
        id: track.id,
        handedness: track.handedness,
        landmarks,
        ...(o.raw.worldLandmarks && { worldLandmarks: o.raw.worldLandmarks }),
        score: o.raw.score,
        features,
      };
      track.hand = hand;
      track.palm = o.palm;
      track.lastSeen = timestamp;
      track.history = motionHistory(features, timestamp);
      visible.push(hand);
      if (isNew) entered.push(hand);
    });

    const left: Hand[] = [];
    tracks = tracks.filter((track) => {
      if (track.lastSeen === timestamp) return true;
      if (timestamp - track.lastSeen <= grace) return true;
      if (track.hand) left.push(track.hand);
      return false;
    });

    visible.sort((a, b) => idNumber(a.id) - idNumber(b.id));
    const pair =
      visible.length === 2 ? computeTwoHandFeatures(visible[0]!, visible[1]!) : undefined;
    const frame: HandFrame = { timestamp, hands: visible, ...(pair && { pair }) };
    return { frame, entered, left };
  }

  function reset(): readonly Hand[] {
    const ended = tracks.flatMap((t) => (t.hand ? [t.hand] : []));
    tracks = [];
    return ended;
  }

  return {
    process,
    reset,
    setFingerOptions(next) {
      fingers = next;
    },
    get trackedCount() {
      return tracks.length;
    },
  };
}

function idNumber(id: string): number {
  return Number(id.slice(id.lastIndexOf('-') + 1));
}
