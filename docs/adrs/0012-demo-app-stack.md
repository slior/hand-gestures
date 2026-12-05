# ADR-0012: Demo app: Vite + vanilla TypeScript, consuming the package by name

- Status: Accepted
- Assumes: [ADR-0002](./0002-monorepo-npm-workspaces.md)
- Supersedes: none
- Date: 2026-12-05

## Context

The demo (and later the drawing app) should show how a plain web app uses the library and
help tune gestures. It must not hide packaging problems.

## Decision

- **Vite** dev server and build, **vanilla TypeScript**, no UI framework; Canvas 2D for
  drawing.
- Imports `hand-gestures` (and subpaths) by name. In dev, a Vite alias points to the
  library source for hot reload; a separate check builds against `dist`.

## Alternatives considered

- React (or another framework): nicer for the tuning panel, but makes the demo look
  framework-dependent and adds weight. A small React wrapper/demo could come later.

## Consequences

- Demo UI code is a bit more manual. The library's framework-agnosticism is visible.
