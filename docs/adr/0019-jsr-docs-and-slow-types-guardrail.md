# ADR 0019: JSR Docs & Slow-Types Guardrail (`pnpm check:docs`)

- **Status:** Accepted
- **Date:** 2027-01-02

## Context

`greyboxed` `0.1.0` publishes to npm only (not JSR), because JSR does not support `bin` fields needed for the `greyboxed`, `gb`, and `create-greyboxed` CLIs and works less cleanly with bundled CSS and worker URLs.

However, JSR's official static analyzer (`deno doc --lint` and `deno doc --json`) catches real API hygiene issues that TypeScript `tsc` and Oxlint miss:

1. **Slow types**: missing explicit return types, missing explicit exported constant types, and public signatures referencing unexported internal types (`private-type-ref`).
2. **Documentation gaps**: undocumented top-level exported functions and classes, plus declining overall doc coverage.

## Decision

Add `pnpm check:docs` (`scripts/check-jsr-docs.ts`) to `pnpm check:full` and install Deno `2.x` via `denoland/setup-deno@v2` in `.github/workflows/ci.yml` (`check-full` job) and `.github/workflows/release.yml`.

The verifier checks the 8 public workspace entrypoints (`@greyboxed/contracts`, `@greyboxed/sim`, `@greyboxed/render-three`, `@greyboxed/ui`, `@greyboxed/runtime`, `@greyboxed/workbench`, `@greyboxed/guardrails`, and `greyboxed`) with a generated `file://` workspace import map:

- **Fails on**:
  - `missing-return-type`
  - `private-type-ref` (except the 7 branded unit `unique symbol`s in `packages/contracts/src/units.ts`, diagnostics attributed to files outside the package, or symbols exported by a sibling workspace package)
  - `missing-explicit-type` (except Zod schema constants ending in `Schema`)
  - Missing JSDoc on any top-level exported `function` or `class`
  - Missing Deno CLI or `deno doc --json` execution failure
- **Reports (non-blocking)**:
  - Per-package and overall exported symbol JSDoc coverage percentage
  - Remaining `missing-jsdoc` count on non-function/class exports
  - `--json` mode for agents and CI scripts

## Consequences

- Public package boundaries stay JSR-ready (no slow types, explicit exports, documented functions/classes) even while distribution remains npm-first.
- Developers and CI runners need Deno 2.x installed (`brew install deno` locally; `denoland/setup-deno@v2` in GitHub Actions).
- Running `check:docs` inside `check:full` adds a small parallelized check across the 8 entrypoints (~1-3s locally).
