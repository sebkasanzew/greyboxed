# Hybrid package topology: private workspaces bundled into a single `greyboxed` umbrella package

Internal packages (`@greyboxed/contracts`, `@greyboxed/sim`, `@greyboxed/render-three`, `@greyboxed/app`) remain **private workspace packages** preserving [ADR 0003](0003-workspace-packages.md) module-resolution boundaries (`three` only in `@greyboxed/render-three`, Rapier only in `@greyboxed/sim`). Downstream consumers install a **single version-locked npm package `greyboxed`** (`0.1.0`, Three.js-style `0.minor.patch` versioning) exposing strict ESM subpath exports:

- `greyboxed` — `defineConfig`, `GreyboxedConfigSchema`, `GREYBOXED_VERSION`, and config types
- `greyboxed/contracts` — pure Zod schemas, branded units, `LevelConfig`, ports, and transform buffers
- `greyboxed/sim` — deterministic `SimulationWorld`, `SimulationHost`, Rapier physics, replay, and pacer
- `greyboxed/render-three` — `createThreeView` (WebGPU/WebGL2), scene view, instancing, and inspection helpers
- `greyboxed/workbench` — opt-in lazy **Dev Workbench** host (`createLazyWorkbenchHost`) and adapter seam (named `workbench` rather than `runtime` because `greyboxed/sim` already owns the simulation runtime)
- `greyboxed/testing` — `NullRenderView`, `NullAudioView`, and port contract test suites
- `greyboxed/vite` — `greyboxedVitePlugin()` configuring `worker.format: "es"`, `resolve.dedupe: ["three"]`, `optimizeDeps.exclude` for Rapier, and the `rapier-runtime` chunk group

A build/pack pipeline (`scripts/pack-framework-prototype.ts` in this prototype) bundles the internal `@greyboxed/*` workspaces with Vite 8 / Rolldown into shared ESM chunks under `dist/`, emits rewritten `.d.ts` declarations under `types/`, externalizes `zod`, `@dimforge/rapier3d-deterministic-compat`, `stats-gl`, `three`, and `vite`, and writes a standalone `package.json` with zero `workspace:*` references and Node-compliant `exports` ordering (`types` first, `default` last).

See [docs/research/framework-package-topology.md](../research/framework-package-topology.md) for the full comparison matrix, primary-source citations, and measured tarball consumer benchmarks.

## Considered Options

- **Single monolithic package (`packages/greyboxed/src/*` folders)**: simplifies publishing, but reverts ADR 0003 by placing `three` and `@dimforge/rapier3d-deterministic-compat` in the same `package.json`, downgrading boundary enforcement to lint-only rules.
- **Scoped multi-package publish (`@greyboxed/contracts`, `@greyboxed/sim`, `@greyboxed/render-three`, etc.)**: preserves per-package installs, but multiplies release/provenance overhead, fragments consumer upgrades across 5–8 lines in `package.json`, risks version skew breaking replays/types, and complicates `three` peer deduplication.

## Consequences

- Downstream apps upgrade the entire framework with one line (`pnpm up greyboxed`), keeping contracts, simulation, renderer, workbench seam, testing helpers, and Vite config strictly version-locked.
- `three` is declared in `peerDependencies` (with `greyboxed/vite` enforcing `resolve.dedupe: ["three"]`) so consumer apps never ship duplicate Three.js instances; `vite` and `@types/three` are optional `peerDependencies`.
- `@dimforge/rapier3d-deterministic-compat` stays in `dependencies` (base64-inlined WASM, `sideEffects: false`) and is verified absent from `dist/contracts.js` and `dist/render-three.js`; `three` is verified absent from `dist/contracts.js` and `dist/sim.js`.
- `0.x` versioning follows Three.js conventions: patch releases (`0.1.x`) never alter Rapier version or replay hashes; minor releases (`0.x.0`) carry planned breaking changes and Rapier bumps behind a 1-minor `@deprecated` window.
- Wave 2 will hoist `packages/app/src/bridge/*` and `packages/app/src/dev-workbench/*` into a private `@greyboxed/workbench` workspace package re-exported by both `packages/app` and `greyboxed/workbench`, and add the thin `create-greyboxed` scaffolder.
