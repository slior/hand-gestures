# ADR-0001: Record architecture decisions

- Status: Accepted
- Date: 2026-12-05

## Context

We want the reasoning behind major choices (tracking model, packaging, API shape) to survive
beyond chat threads, and Lior asked for ADRs under `docs/adrs`.

## Decision

Use lightweight ADRs in the MADR style: one Markdown file per decision, numbered
`NNNN-kebab-title.md`, with Status, Context, Decision, Alternatives and Consequences.
Statuses: Proposed, Accepted, Superseded by ADR-NNNN, Deprecated. ADRs are never rewritten
after acceptance; a change of mind is a new ADR that supersedes the old one.

## Alternatives considered

- Architecture doc only (loses the "why" and history).
- Wiki or issue tracker (separate from code; drifts).

## Consequences

- Small overhead per decision. New contributors can read `docs/adrs/README.md` for the index.
- Template: `docs/adrs/template.md`.
