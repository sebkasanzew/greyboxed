# greyboxed

Agent-first 3D browser game template: deterministic Rapier simulation, Three.js WebGPU view with WebGL2 fallback, swappable engine ports, and enforced guardrails.

## Quick Start

```bash
pnpm install
pnpm dev
```

Controls in the greybox scene: **WASD / Arrow keys** to move, **Space** to jump, **R** to reset.

Switch simulation runtime via `VITE_SIM_RUNTIME=local|worker` (default: `local`; see [packages/app/.env.example](./packages/app/.env.example)).

## Workspace Architecture

```text
packages/contracts/      → Branded units, Zod schemas, Snapshot/Level types, ports, contract test suites
packages/sim/            → Deterministic fixed-timestep loop, SeededPrng, InputFrameQueue, Replay runner
packages/physics-rapier/ → Deterministic Rapier3D WASM adapter behind PhysicsPort
packages/view-model/     → Renderer-agnostic Snapshot interpolation (RenderFrame)
packages/render-three/   → Three.js WebGPU/WebGL2 adapter behind RenderViewPort + Meshopt GLTF loader
packages/app/            → Thin bootstrapper: canvas, keyboard input, DebugHud, local & worker bridges
```

Domain vocabulary lives in [GLOSSARY.md](./GLOSSARY.md); key architectural trade-offs live in [docs/adr/](./docs/adr/).

## Verification Tiers

| Command           | Scope                                                                                                                                     |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check:fast` | TypeScript 7 (`typecheck`), `oxlint --type-aware`, `biome check` (format), `vitest`                                                       |
| `pnpm check:full` | `check:fast` + `fallow` (dead code, duplication, complexity, boundaries), `ast-grep`, `assets:validate`, `vite build` + chunk size budget |
| `pnpm check:deep` | Stryker mutation testing (≥ 90% on `sim`, `physics-rapier`, `view-model`) + Playwright E2E (`local` & `worker` bridges)                   |

Git hooks (`lefthook.yml`) run fast checks on pre-commit, Conventional Commits on `commit-msg`, and `pnpm check:full` on pre-push.

## Asset Pipeline

Place source `.glb` models in `assets/raw/`, then run:

```bash
pnpm assets:optimize   # dedup, prune, weld, Meshopt, WebP → packages/app/public/assets/
pnpm assets:validate   # strict glTF-Validator check (fails on errors or warnings)
```

## Coding Agents

There is intentionally no `AGENTS.md` (see [ADR 0005](./docs/adr/0005-skills-instead-of-agents-md.md)). Guardrails are tool-enforced; task-specific skills live in `.agents/skills/` (with `.claude/skills` symlinked to it).

## License

[MIT](./LICENSE)
