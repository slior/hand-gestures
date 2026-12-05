import { HandlerError } from './errors';

/** Where frames come from: an existing `<video>`, a `MediaStream`, or the default camera. */
export type VideoInput = HTMLVideoElement | MediaStream;

/** A ready video plus a function that releases whatever was opened for it. */
export interface VideoSource {
  readonly video: HTMLVideoElement;
  release(): void;
}

/** Default camera constraints: front camera, 720p if available. */
export const DEFAULT_CAMERA: MediaTrackConstraints = {
  facingMode: 'user',
  width: { ideal: 1280 },
  height: { ideal: 720 },
};

function createVideoElement(): HTMLVideoElement {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true;
  return video;
}

function cameraError(error: unknown): HandlerError {
  const name = (error as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return new HandlerError('permission-denied', 'Camera permission was denied', { cause: error });
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NotReadableError') {
    return new HandlerError('no-camera', 'No usable camera was found', { cause: error });
  }
  return new HandlerError('unsupported', 'Could not open the camera', { cause: error });
}

async function play(video: HTMLVideoElement): Promise<void> {
  try {
    await video.play();
  } catch {
    // Autoplay policies may refuse play() without a user gesture; muted inline video is
    // normally allowed. Frames are skipped until the video has data, so carry on.
  }
}

/**
 * Prepares a playing video for the tracker.
 *
 * - `HTMLVideoElement` that already has a `srcObject` or `src`: used as is (the app owns it).
 * - `HTMLVideoElement` without a source: the camera is opened and attached to it, so the app
 *   can show the preview in its own element.
 * - `MediaStream`: attached to a new, detached video element.
 * - nothing: the camera is opened into a new, detached video element.
 *
 * `release()` stops only camera tracks this function opened and detaches what it attached.
 */
export async function openVideoSource(
  input: VideoInput | undefined,
  camera: MediaTrackConstraints = DEFAULT_CAMERA,
): Promise<VideoSource> {
  if (typeof document === 'undefined') {
    throw new HandlerError('unsupported', 'hand-gestures needs a browser (no document found)');
  }

  if (input instanceof HTMLVideoElement && (input.srcObject || input.src)) {
    return { video: input, release() {} };
  }

  if (typeof MediaStream !== 'undefined' && input instanceof MediaStream) {
    const video = createVideoElement();
    video.srcObject = input;
    await play(video);
    return {
      video,
      release() {
        video.srcObject = null;
      },
    };
  }

  const mediaDevices = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices;
  if (!mediaDevices?.getUserMedia) {
    throw new HandlerError(
      'unsupported',
      'Camera access is not available (needs a secure context: HTTPS or localhost)',
    );
  }
  let stream: MediaStream;
  try {
    stream = await mediaDevices.getUserMedia({ video: camera, audio: false });
  } catch (error) {
    throw cameraError(error);
  }
  const video = input instanceof HTMLVideoElement ? input : createVideoElement();
  video.srcObject = stream;
  await play(video);
  return {
    video,
    release() {
      for (const track of stream.getTracks()) track.stop();
      if (video.srcObject === stream) video.srcObject = null;
    },
  };
}
