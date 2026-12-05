# ADR-0001: Record architecture decisions

- Status: Accepted
- Assumes: none
- Supersedes: none
- Date: 2026-12-05

## Context

We want the reasoning behind major choices (tracking model, packaging, API shape) to survive
beyond chat threads, and Lior asked for ADRs under `docs/adrs`.

## Decision

Use lightweight ADRs in the MADR style: one Markdown file per decision, numbered
`NNNN-kebab-title.md`, with Status, Context, Decision, Alternatives and Consequences.
Statuses: Proposed, Accepted, Superseded by ADR-NNNN, Deprecated. ADRs are never rewritten
after acceptance; a change of mind is a new ADR that supersedes the old one.

Every ADR's status block also lists:

- `Assumes:` the ADRs it relies on being accepted (or `none`).
- `Supersedes:` the ADRs whose decisions it replaces (or `none`). The superseded ADR's
  status changes to `Superseded by ADR-NNNN`, linking back.

Every reference to another ADR is a relative Markdown link to its file, for example
`[ADR-0003](./0003-hand-tracking-runtime.md)`. Together these links make the evolution of
decisions traceable.

## Alternatives considered

- Architecture doc only (loses the "why" and history).
- Wiki or issue tracker (separate from code; drifts).

## Consequences

- Small overhead per decision. New contributors can read `docs/adrs/README.md` for the index.
- Template: `docs/adrs/template.md`.
