# ADR-0002: Monorepo with npm workspaces separating library and demo

- Status: Accepted
- Assumes: none
- Supersedes: none
- Date: 2026-12-05

## Context

The library must be reusable by other apps, and the demo apps must be clearly separate. We
also want to develop both together with fast feedback.

## Decision

One git repo, npm workspaces: `packages/*` for publishable libraries (today
`packages/hand-gestures`), `apps/*` for private demo apps (today `apps/demo`). Root `package.json`
is `private` and only holds shared dev tooling and scripts. Apps import the library **only by
its package name and public subpaths**, never via relative paths into `packages/`. Apps are
marked `private: true` and ignored by Changesets.

## Alternatives considered

- Two repos (library, demo): clean but slow to iterate, needs `npm link` or publishing.
- Single package with a `demo/` folder: blurs the boundary; demo deps leak into the library.
- pnpm workspaces or Turborepo/Nx: stronger tooling, but Lior asked for npm and the repo is
  small. Can be revisited if more packages appear.

## Consequences

- `npm install` at the root links `hand-gestures` into `apps/demo/node_modules`.
- The demo is a realistic consumer, which catches packaging mistakes early.
- Root scripts fan out with `--workspaces --if-present`.
