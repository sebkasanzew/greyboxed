# 0017: End-to-End Integration of `greyboxed@0.1.0`, `create-greyboxed`, and Multi-PM E2E

- **Status:** Accepted
- **Date:** 2027-01-02

## Decision

Consolidate the framework into **2** unscoped npm packages (`greyboxed` and `create-greyboxed`, owned under `sebkas` or an available free npm org) built from private `@greyboxed/*` workspaces (preserving [ADR 0003](0003-workspace-packages.md) and [ADR 0011](0011-runtime-ui-workbench-and-html-surface.md)):

- **`greyboxed@0.1.0`** (`2170.3 KB` tarball, `6525.1 KB` unpacked, `342` files, `135` rewritten `.d.ts` files)
  - Subpaths: `.`, `./contracts`, `./sim`, `./render-three`, `./runtime`, `./ui`, `./workbench`, `./testing`, `./vite`, `./ui/select-control.css`, `./runtime/touch-controls.css`, `./workbench/tokens.css`, `./workbench/workbench.css`, `./guardrails`, `./guardrails/fallow`, `./guardrails/vitest`, `./guardrails/oxlint`, `./guardrails/biome`, `./guardrails/tsconfig`, `./guardrails/rules`, `./guardrails/rules/*`
  - CLI binary: `greyboxed` (`dist/bin/greyboxed.js`, lazy React Ink v8)
  - Bundled top-level `skills/` (pnpm 12 native discovery + `greyboxed skills sync`) and `docs/` (`GLOSSARY.md` + generated `llms.txt`)
  - Optional `peerDependencies`: `three`, `@types/three`, `vite`
  - Runtime `dependencies`: `@dimforge/rapier3d-deterministic-compat`, `@gltf-transform/core`, `@ui-sdk/core`, `@ui-sdk/web`, `ink`, `react`, `stats-gl`, `zod`
- **`create-greyboxed@0.1.0`** (`24.6 KB` tarball, `92.7 KB` unpacked, `4` files)
  - Auto-detects `pnpm`, `npm`, or `bun` via `npm_config_user_agent` (override `--pm pnpm|npm|bun`)
  - Scaffolds **10 files** for `pnpm` (incl. `pnpm-workspace.yaml` with `allowBuilds` and `permissions.greyboxed.skills: true`) and **9 files** for `npm`/`bun`, wiring `bootstrapGreyboxedApp` (`greyboxed/runtime`) + lazy `?dev=1` `mountDevWorkbench` (`greyboxed/workbench`) + minimal 6-line managed `AGENTS.md` pointer block (synced on `greyboxed dev` unless `agentRules: false`).

## Measured Multi-PM E2E Benchmarks (`pnpm framework:e2e`)

| Step                                 | `pnpm` (10 files) | `npm` (9 files) | `bun` (9 files) |
| ------------------------------------ | ----------------: | --------------: | --------------: |
| Scaffold                             |             36 ms |           31 ms |           32 ms |
| Install (`file:` tarball)            |            297 ms |       11,764 ms |        9,442 ms |
| `greyboxed skills sync --json`       |             60 ms |          364 ms |          107 ms |
| `greyboxed skills status --json`     |             53 ms |               — |               — |
| `greyboxed doctor --json`            |            100 ms |          195 ms |           60 ms |
| `greyboxed check --fast --json`      |          1,891 ms |               — |               — |
| `greyboxed check --full --json`      |          1,586 ms |               — |               — |
| Negative `Math.random()` catch       |            439 ms |               — |               — |
| `greyboxed build --json` (Vite 8)    |            702 ms |          730 ms |               — |
| `greyboxed upgrade --json`           |             57 ms |               — |               — |
| 60-tick Rapier3D replay (`e7ca7933`) |            495 ms |               — |               — |

Both tarballs pass `publint --strict`, `attw --profile esm-only` (excluding non-JS/TS YAML/CSS entrypoints), manifest checks, and contain zero `workspace:*` references.
