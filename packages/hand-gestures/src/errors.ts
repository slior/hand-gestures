/** Machine-readable error codes (ADR-0006). */
export type HandlerErrorCode =
  /** The user or browser denied camera access. */
  | 'permission-denied'
  /** No camera is available. */
  | 'no-camera'
  /** The tracking model or its runtime files failed to load. */
  | 'model-load-failed'
  /** The browser lacks a required API (getUserMedia, WebAssembly, ...). */
  | 'unsupported'
  /** The tracker threw while processing a frame. */
  | 'tracker-failed'
  /** A custom recognizer threw. Reported, but never stops the pipeline. */
  | 'recognizer-failed'
  /** An event listener threw. Reported, but never stops the pipeline. */
  | 'listener-error'
  /** An option is out of range or the wrong type. Thrown when the options are passed. */
  | 'invalid-options'
  /** The method is not allowed in the current lifecycle state. */
  | 'invalid-state';

/** Error type for everything the library reports. Check `code` rather than the message. */
export class HandlerError extends Error {
  override readonly name: string = 'HandlerError';
  readonly code: HandlerErrorCode;

  constructor(code: HandlerErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.code = code;
  }
}

/** Type guard for {@link HandlerError}, optionally for one code. */
export function isHandlerError(value: unknown, code?: HandlerErrorCode): value is HandlerError {
  return value instanceof HandlerError && (code === undefined || value.code === code);
}
