# ADR-0007: Normalized, mirrored coordinates and real-world handedness

- Status: Accepted
- Assumes: [ADR-0003](./0003-hand-tracking-runtime.md)
- Supersedes: none
- Date: 2026-12-05

## Context

Apps should not care about video resolution or mirroring. The tracker reports landmarks
normalized to the input image, which is not what the user sees: front-camera previews are
usually mirrored, the displayed video is often cropped or scaled with `object-fit`, and the
"handedness" label depends on whether the input was mirrored. If each app handles this itself,
the result is scattered pixel math and hard-coded flips (`width - x`) that break when the
resolution or layout changes.

## Decision

- Public positions are normalized to the displayed video: `x`, `y` in `[0, 1]`, origin
  top-left, `y` down; `z` relative depth.
- `mirror: true` by default (selfie view): screen-right equals the user's right.
- `handedness` always means the user's actual hand.
- `toElement(point, element, { fit })` maps to CSS pixels, handling `object-fit: cover/contain`.
- World landmarks (meters, hand-centered) are exposed unchanged for 3D use cases.

## Alternatives considered

- Pixel coordinates: tied to video size, breaks on resize.
- Unmirrored by default: confusing for the typical front-camera case.

## Consequences

- One place (the Normalizer) owns all flipping. Rear-camera apps set `mirror: false`.
