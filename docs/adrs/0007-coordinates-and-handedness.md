# ADR-0007: Normalized, mirrored coordinates and real-world handedness

- Status: Proposed
- Date: 2026-12-05

## Context

Apps should not care about video resolution or mirroring. The reference repo mixed pixel
coordinates, manual `1920 - x` flips and canvas transforms.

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
