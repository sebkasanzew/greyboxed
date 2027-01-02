# 0018: Hybrid Package Topology (`greyboxed` Umbrella + Private `@greyboxed/*` Workspaces)

- **Status:** Accepted
- **Date:** 2027-01-02
- **Research:** [`docs/research/framework-package-topology.md`](../research/framework-package-topology.md)

## Decision

Internal packages (`@greyboxed/contracts`, `@greyboxed/sim`, `@greyboxed/render-three`, `@greyboxed/ui`, `@greyboxed/runtime`, `@greyboxed/workbench`, `@greyboxed/guardrails`, `@greyboxed/cli`, `@greyboxed/app`) remain **private workspace packages** inside `greyboxed-monorepo`, preserving [ADR 0003](0003-workspace-packages.md) and [ADR 0011](0011-runtime-ui-workbench-and-html-surface.md) boundaries (`three` only in `@greyboxed/render-three`, Rapier only in `@greyboxed/sim`, zero `@ui-sdk/*` in `@greyboxed/runtime`).

Downstream consumers install **exactly 2** version-locked unscoped npm packages (owned under `sebkas` or an available free npm org such as `greyboxed-dev`/`greyboxed-3d`):

1. **`greyboxed`** (`0.1.0`) exposing strict ESM subpath exports:
   - `.` — `defineConfig`, `GreyboxedConfigSchema` (incl. `agentRules?: boolean`), `GREYBOXED_VERSION`
   - `./contracts` — pure Zod schemas, branded units, `LevelConfig`, ports, and transform buffers
   - `./sim` — deterministic `SimulationWorld`, `SimulationHost`, Rapier physics, replay, and pacer
   - `./render-three` — `createThreeView` (WebGPU/WebGL2), scene view, instancing, and inspection helpers
   - `./runtime` — hoisted `bootstrapGreyboxedApp`, bridges, audio, input, replay (zero `@ui-sdk/*`)
   - `./ui` — hoisted `@ui-sdk/web` HUD helpers, `SceneEntityOverlay`, `HtmlSurface`
   - `./workbench` — hoisted lazy Dev Workbench + `mountDevWorkbench` + `createLazyWorkbenchHost`
   - `./testing` — `NullRenderView`, `NullAudioView`, and port contract test suites
   - `./vite` — `greyboxedVitePlugin()` (`worker.format: "es"`, `resolve.dedupe: ["three"]`, Rapier chunking)
   - `./ui/select-control.css`, `./runtime/touch-controls.css`, `./workbench/tokens.css`, `./workbench/workbench.css`
   - `./guardrails` (+ `./guardrails/fallow`, `./guardrails/vitest`, `./guardrails/oxlint`, `./guardrails/biome`, `./guardrails/tsconfig`, `./guardrails/rules`, `./guardrails/rules/*`)
   - `bin`: `{ "greyboxed": "./dist/bin/greyboxed.js" }`
   - Bundled top-level `skills/` (pnpm 12 native discovery + `greyboxed skills sync`) and `docs/` (`GLOSSARY.md`, `llms.txt` index)
2. **`create-greyboxed`** (`0.1.0`) — standalone PM-aware (`pnpm`/`npm`/`bun`) thin-consumer scaffolder writing ≤10 files (`10` for `pnpm`, `9` for `npm`/`bun`).

Dependency split on `greyboxed`:

- `peerDependencies` (all marked optional in `peerDependenciesMeta`): `three`, `@types/three`, `vite`
- `dependencies`: `@dimforge/rapier3d-deterministic-compat`, `@ui-sdk/core`, `@ui-sdk/web`, `@gltf-transform/core`, `stats-gl`, `zod`, `ink`, `react`

## Considered Options

- **Single monolithic source package:** rejected because it breaks ADR 0003 dependency boundaries inside the monorepo.
- **Multi-package `@greyboxed/*` npm publish:** rejected because it fragments consumer upgrades and multiplies provenance/peer-dedupe overhead.

## Consequences

- Consumers upgrade the entire framework, guardrails, docs, CLI, and skills in a single version-locked update (`greyboxed`).
- `scripts/pack-framework-prototype.ts` verifies `dist/contracts.js`, `dist/sim.js`, and `dist/runtime.js` isolation invariants on every build.
