# ADR-0010: Semver with Changesets; publish from CI with provenance

- Status: Accepted
- Assumes: [ADR-0002](./0002-monorepo-npm-workspaces.md), [ADR-0008](./0008-build-tooling.md)
- Supersedes: none
- Date: 2026-12-05

## Context

We need predictable versions, a changelog, and safe publishing.

## Decision

- Semantic versioning; stay on `0.x` until the event API is stable, then `1.0.0`.
- **Changesets** for version bumps and `CHANGELOG.md`; the demo is ignored.
- Publish from GitHub Actions with `npm publish --provenance` (trusted publishing), never
  from a laptop. Nothing is published or pushed without Lior's explicit go-ahead; publishing
  is on hold for now.
- Package name: `hand-gestures` (unscoped; available on npm as of 2026-12-05). License: MIT.

## Alternatives considered

- Manual `npm version`: error-prone changelog.
- semantic-release: commit-message driven, more rigid.

## Consequences

- Contributors add a changeset per user-visible change (`npm run changeset`).
