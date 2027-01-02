# Framework Package Topology Research (`0.1.0`)

> **Scope:** Primary-source comparison of three npm distribution topologies for turning `greyboxed` into an upgradable Web 3D framework (`0.x` versioning, Three.js-style), validated by a runnable umbrella prototype (`packages/greyboxed/`) and an isolated 9-file `pnpm pack` tarball consumer fixture.

## Verdict

**Adopt the Hybrid Topology (Option C):** keep `@greyboxed/contracts`, `@greyboxed/sim`, `@greyboxed/render-three`, and `@greyboxed/app` as **private internal workspace packages** (preserving [ADR 0003](../adr/0003-workspace-packages.md) module-resolution boundaries), and bundle/publish a **single version-locked umbrella npm package `greyboxed`** (`0.1.0`) with strict subpath exports (`.`, `./contracts`, `./sim`, `./render-three`, `./workbench`, `./testing`, `./vite`) plus a thin scaffolder (`create-greyboxed`, Wave 2).

## Comparison of 3 Topologies

| Criterion                                        | Option A: Single Monolithic Package | Option B: Scoped Multi-Package (`@greyboxed/*`)   | Option C: Hybrid (Winner)                                               |
| ------------------------------------------------ | ----------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------- |
| **ADR 0003 enforcement**                         | **Regresses** to lint-only folders  | Preserved in repo & npm                           | **Preserved** in repo (`private: true` workspaces) + verified in build  |
| **Upgrade ergonomics**                           | `pnpm up greyboxed` (1 line)        | 5–8 coordinated `@greyboxed/*` packages           | **`pnpm up greyboxed` (1 line)**                                        |
| **Version skew / replay mismatch risk**          | None (1 version)                    | High (`@greyboxed/sim` vs `@greyboxed/contracts`) | **None** (1 version-locked tarball)                                     |
| **`three` deduplication**                        | Single `peerDependencies.three`     | Fragile peer ranges across multiple packages      | **Single `peerDependencies.three`** + `resolve.dedupe: ["three"]`       |
| **Rapier WASM isolation**                        | Risky (`three` & Rapier share deps) | Separate package                                  | **Verified** (`dist/contracts.js` & `dist/sim.js` never import `three`) |
| **Headless Node tree-shaking**                   | Must guard carefully                | Natural per-package install                       | **Clean subpath ESM entries** (`sideEffects: ["**/*.css"]`)             |
| **Publish / OIDC / Provenance complexity**       | Low (1 package)                     | High (multi-package release train)                | **Low** (1 framework package + optional thin `create-greyboxed`)        |
| **Consumer `package.json` dependency footprint** | 1 line                              | 4–6 lines                                         | **1 line** (`greyboxed`) + `three` peer                                 |

## Primary-Source Facts Verified

1. **Node.js `package.json` `exports` condition ordering** ([Node.js Modules: Packages](https://nodejs.org/api/packages.html#conditional-exports)):
   - Key order is significant; earlier conditions win.
   - `"types"` **must** be first for TypeScript resolution.
   - `"default"` **must** be last as the generic fallback.
   - Our emitted `exports` map puts `types` first and `default` last on every subpath.
2. **Vite 8 / Rolldown worker & WASM handling** ([Vite `worker.format`](https://vite.dev/config/worker-options.html#worker-format), [Vite `optimizeDeps`](https://vite.dev/config/dep-optimization-options.html#optimizedeps-exclude)):
   - `worker.format` defaults to `'iife'`, which fails on top-level await / dynamic imports inside workers; `greyboxed/vite` sets `worker.format: "es"`.
   - `optimizeDeps.exclude` skips dev pre-bundling for WASM-bearing packages; `greyboxed/vite` excludes `@dimforge/rapier3d-deterministic-compat`.
   - Vite 8's `configLoader: 'native'` warns when local TypeScript imports inside `vite.config.ts` omit the `.ts` extension (`import greyboxedConfig from "./greyboxed.config.ts"` resolves cleanly with zero warnings).
3. **Installed dependency realities** (inspected directly in `node_modules`):
   - `@dimforge/rapier3d-deterministic-compat@0.21.0`: ships a single 4.2 MB `dist/rapier.mjs` with **WebAssembly inlined as base64**, `sideEffects: false`, and `exports["."]` (`types`, `require`, `import`). No separate `.wasm` static asset copy plugin is required.
   - `three@0.188.0`: declares `sideEffects: ["./src/nodes/**/*"]` and exposes `./webgpu`, `./addons/*`, and `./tsl`. Keeping `three` in `peerDependencies` (never bundled) avoids `WARNING: Multiple instances of Three.js being imported` ([Three.js library guidance](https://threejs.org/docs/)); `greyboxed/vite` additionally enforces `resolve.dedupe: ["three"]`.
4. **TypeScript 7 declaration emit (`typescript@7.1.2`)**:
   - Emitting `.d.ts` from a staged `tsconfig.emit.json` with `types: []` and `rootDir: packages/` produces clean library declarations without leaking Node globals.
   - Rewriting internal `@greyboxed/*` import specifiers to relative `.js` paths yields 44 rewritten `.d.ts` files and **zero `workspace:*` references** in the packed manifest.

## Packed Subpath Contract (`greyboxed@0.1.0`)

| Subpath                  | Purpose                                                      | External Runtime Imports                          |
| ------------------------ | ------------------------------------------------------------ | ------------------------------------------------- |
| `greyboxed`              | `defineConfig`, `GreyboxedConfigSchema`, `GREYBOXED_VERSION` | `zod`                                             |
| `greyboxed/contracts`    | Pure schemas, units, `LevelConfig`, ports, transform buffer  | `zod`                                             |
| `greyboxed/sim`          | `SimulationWorld`, `SimulationHost`, Rapier, replay, pacer   | `@dimforge/rapier3d-deterministic-compat`         |
| `greyboxed/render-three` | `createThreeView` (WebGPU/WebGL2), scene view, instancing    | `three`, `three/addons/*`, dynamic `three/webgpu` |
| `greyboxed/workbench`    | `createLazyWorkbenchHost` & replaceable workbench seam       | _none_ (zero imports)                             |
| `greyboxed/testing`      | `NullRenderView`, `NullAudioView`, view/audio contract tests | _none_ (internal contract chunks only)            |
| `greyboxed/vite`         | `greyboxedVitePlugin()` (ES workers, Rapier chunk, dedupe)   | _none_ (`vite` is an optional peer dependency)    |

### Why `./workbench` Instead of `./runtime`?

`greyboxed/sim` already owns the simulation runtime (`SimulationHost`, `SimulationWorld`, `SimulationFramePacer`). `./workbench` isolates the **opt-in, lazily mounted developer tooling seam** so release `/` never pays for UI/editor dependencies. In Wave 2, `packages/app/src/bridge/*` and `packages/app/src/dev-workbench/*` can be hoisted into a private `@greyboxed/workbench` internal workspace package re-exported by both `packages/app` and `greyboxed/workbench` without touching `packages/app` in this RFC.

## Downstream Consumer Layout (9 Files, 163 Source LOC)

```text
my-game/
├── package.json              # "greyboxed": "0.1.0", "three": "0.188.0" (+ vite/ts devDeps)
├── tsconfig.json             # strict TS 7 config (erasableSyntaxOnly, noUncheckedIndexedAccess)
├── index.html                # mounts <div id="app"> + /src/main.ts
├── greyboxed.config.ts       # defineConfig({ id, appName, levels, sim, render, assets, ... })
├── vite.config.ts            # plugins: [greyboxedVitePlugin({ config: greyboxedConfig })]
└── src/
    ├── main.ts               # createThreeView + worker bridge + lazy import("greyboxed/workbench")
    ├── levels/
    │   └── main-level.ts     # LevelConfigInput using greyboxed/contracts
    └── sim/
        ├── rules.ts          # deterministic SimulationWorld + ReplayRecorder + runReplay
        └── worker.ts         # SimulationHost inside ES module Web Worker
```

## Measured Benchmarks (Isolated `pnpm pack` Consumer)

Measured against `/tmp/greyboxed-ws1-pack/greyboxed-0.1.0.tgz` installed into `/tmp/greyboxed-ws1-consumer` via `pnpm install --offline --ignore-workspace` (zero workspace symlinks; verified `node_modules/greyboxed` resolves to `.pnpm/greyboxed@file+...greyboxed-0.1.0.tgz`).

| Metric                                            | Measured Value                                   |
| ------------------------------------------------- | ------------------------------------------------ |
| Tarball size (`greyboxed-0.1.0.tgz`)              | **212.9 kB** (`216K` on disk)                    |
| Unpacked package size                             | **952.3 kB** (88 files, 44 rewritten `.d.ts`)    |
| `workspace:*` references in packed `package.json` | **0**                                            |
| Consumer app files (excl. lockfile)               | **9 files** (**163 LOC**)                        |
| `pnpm install --offline --ignore-workspace`       | **145 ms** (`30` packages, 96% store reuse)      |
| `pnpm list three --depth 5`                       | **1 instance** (`three@0.188.0`, deduplicated)   |
| Consumer `tsc --noEmit` (TS 7.1.2 strict)         | **exit 0** (`80 ms` warm; `435 ms` first run)    |
| Headless Node 26 `SimulationWorld` + `runReplay`  | **exit 0** (`hash: e46fe496`, `73 ms`, 60 ticks) |
| Consumer `vite build` (Vite 8.4.6 / Rolldown)     | **exit 0** (`147 ms` built, 0 warnings)          |
| Emitted `dist/index.html`                         | **0.45 kB** (gzip `0.30 kB`)                     |
| Emitted `dist/assets/main-*.js`                   | **33.04 kB** (gzip `8.94 kB`)                    |
| Emitted `dist/assets/three.core-*.js`             | **256.44 kB** (gzip `66.47 kB`)                  |
| Emitted `dist/assets/index-*.js`                  | **578.56 kB** (gzip `147.65 kB`)                 |
| Emitted `dist/assets/three.webgpu-*.js` (dynamic) | **633.77 kB** (gzip `176.01 kB`)                 |
| Emitted `dist/assets/worker-*.js` (Rapier WASM)   | **4,481.34 kB** (ES module worker)               |

_Note:_ Because the prototype `workbench.js` entry is tiny (~1.5 kB with zero imports), Rolldown folded it into `main-*.js` in this minimal fixture. Once Wave 2 wires the real `@ui-sdk/web` Dev Workbench UI, it will emit as its own lazy async chunk.

## `0.x` Versioning & Upgrade Policy (Three.js-Style)

- **Version scheme:** `0.<minor>.<patch>` starting at `0.1.0`.
  - **Patch (`0.1.x`):** bug fixes, doc updates, non-breaking perf improvements, and deterministic-safe internal refactors. **Never** changes Rapier physics binary or replay hash output.
  - **Minor (`0.x.0`):** new features, additive config fields, planned breaking changes, or Three.js / Rapier minor upgrades. Consumers upgrade with a single command: `pnpm up greyboxed`.
- **Deprecation window:** Deprecated APIs carry `@deprecated` JSDoc + migration target for **at least 1 minor release** before removal (e.g., deprecated in `0.2.0`, removed in `0.3.0`).
- **Physics-runtime replay contract:** Every **Replay** and **Simulation Checkpoint** records `physicsRuntime: { id, version }` (`@dimforge/rapier3d-deterministic-compat`). Any Rapier bump **must** be a minor release (`0.x.0`), documented in release notes with a clear replay-compatibility notice, and enforced at runtime by `ReplayMismatchError` / `CheckpointMismatchError`.
- **Doctor / migration notes (Wave 2):** Each minor release publishes a migration section linked from `greyboxed doctor` (comparing installed `greyboxed`, `three`, `vite`, and `greyboxed.config.ts` schema validation).
