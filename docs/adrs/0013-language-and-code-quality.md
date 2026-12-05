# ADR-0013: TypeScript strict, ESLint and Prettier

- Status: Accepted
- Assumes: [ADR-0002](./0002-monorepo-npm-workspaces.md)
- Supersedes: none
- Date: 2026-12-05

## Context

Consistent, typed code across the workspace.

## Decision

- TypeScript (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
  `verbatimModuleSyntax`, `isolatedDeclarations` for the library) via a shared
  `tsconfig.base.json`.
- ESLint flat config with `typescript-eslint`; Prettier for formatting; EditorConfig.

## Alternatives considered

- Biome (lint + format in one fast tool): good option if Lior prefers fewer tools.

## Consequences

- Two dev tools to keep updated; widely known.
