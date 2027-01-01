# greyboxed

Ultra-reliable deterministic 3D sims built by coding agents — deterministic Rapier3D simulation, Three.js WebGPU view with WebGL2 fallback, coherent local & Web Worker Simulation Bridge, and tool-enforced guardrails.

## Quick Start

```bash
pnpm install
pnpm dev
```

Controls in the greybox scene: **WASD / Arrow keys** to move (camera-relative), **Q / E or Mouse Drag** to orbit 3D look direction, **Space** to jump, **R** to reset.

Switch simulation runtime via `VITE_SIM_RUNTIME=local|worker` (default: `local`; see [packages/app/.env.example](./packages/app/.env.example)).

## Workspace Architecture

```text
packages/contracts/    → Branded units, Zod-inferred Level/Input/Replay schemas, spatial Snapshot & SimulationEvent contracts, RenderViewPort & SimulationBridge
packages/sim/          → Deep deterministic Rapier3D Simulation, dynamic Entity registry, discrete Tick events, kind-agnostic interpolation, coherent FramePacer, InputFrameQueue & Replay runner
packages/render-three/ → Three.js WebGPU/WebGL2 adapter behind RenderViewPort, multi-shape & Meshopt .glb loader, dt-independent 3D orbit camera
packages/app/          → Thin bootstrapper: canvas, latched 3D keyboard/pointer InputSource, DebugHud, local & worker Simulation Bridges
```

Domain vocabulary lives in [GLOSSARY.md](./GLOSSARY.md); key architectural trade-offs live in [docs/adr/](./docs/adr/); using `greyboxed` as a starter template (browsing `/examples/` and running `pnpm template:init`) is documented in [docs/TEMPLATE-USAGE.md](./docs/TEMPLATE-USAGE.md); Vercel preview deployments and multi-page playground hosting are documented in [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md); deferred 3D & agentic scaling topics live in [docs/FUTURE-IMPROVEMENTS.md](./docs/FUTURE-IMPROVEMENTS.md).

## Verification Tiers

| Command           | Scope                                                                                                                                     |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check:fast` | TypeScript 7 (`typecheck`), `oxlint --type-aware`, `biome check` (format), `vitest`                                                       |
| `pnpm check:full` | `check:fast` + `fallow` (dead code, duplication, complexity, boundaries), `ast-grep`, `assets:validate`, `vite build` + chunk size budget |
| `pnpm check:deep` | Stryker mutation testing (≥ 90% on `sim`) + Playwright E2E (`local` & `worker` bridges)                                                   |

Git hooks (`lefthook.yml`) run fast checks on pre-commit, Conventional Commits on `commit-msg`, and `pnpm check:full` on pre-push.

## Asset Pipeline

Place source `.glb` models in `assets/raw/` (tag collision meshes with `collider` / `static` and spawn nodes with `spawn`), then run:

```bash
pnpm assets:optimize   # dedup, prune, weld, trimesh collider manifest, Meshopt, WebP → packages/app/public/assets/
pnpm assets:validate   # strict glTF-Validator check (fails on errors or warnings)
```

## Coding Agents

There is intentionally no `AGENTS.md` (see [ADR 0005](./docs/adr/0005-skills-instead-of-agents-md.md)). Guardrails are tool-enforced; task-specific skills live in `.agents/skills/` (with `.claude/skills` symlinked to it).

## License

[MIT](./LICENSE)
