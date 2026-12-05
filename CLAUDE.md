# CLAUDE.md

Guidance for Claude (and other contributors) working in this repository.

## Project

- `packages/hand-gestures`: the published library (ESM only, built with tsdown).
- `apps/demo`: private Vite demo app; imports the library only by its package name.
- `docs/architecture.md`, `docs/plan-library.md`, `docs/plan-demo.md`: architecture and plans.
- `docs/adrs/`: architecture decision records (index in `docs/adrs/README.md`).
- Use Node 24 (`nvm use`, see `.nvmrc`) and npm 11+.

## Architecture decision records

When writing or changing an ADR:

- Start from `docs/adrs/template.md` and use the next free number.
- In the status block, add `- Assumes:` listing every ADR the decision relies on being
  accepted, and `- Supersedes:` listing every ADR whose decision it replaces. Write `none`
  when there are none. This is how we track the evolution of decisions.
- When an ADR supersedes another, change the old ADR's status to
  `Superseded by [ADR-NNNN](./NNNN-title.md)`; do not otherwise rewrite accepted ADRs.
- Every reference to another ADR is a relative Markdown link to its file, for example
  `[ADR-0003](./0003-hand-tracking-runtime.md)`.
- Update the table in `docs/adrs/README.md` (status and Assumes columns).

## Git

- Do not commit, push or publish unless Lior asks for it.
