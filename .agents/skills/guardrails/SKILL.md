---

name: guardrails
description: Diagnosing a failing check:fast, check:full, check:deep, or git hook failure and fixing its root cause.
---

Fix the underlying issue rather than adding suppression comments (`@ts-ignore`, `oxlint-disable`, `biome-ignore`, `fallow-ignore`) or bypassing hooks (`--no-verify`).

## Tool ownership

- **TypeScript 7 (`pnpm typecheck`)**: strict types across all package `tsconfig.json` and `tsconfig.worker.json` files (erasable syntax, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).
- **Oxlint (`pnpm lint`)**: sole linter, type-aware (`no-floating-promises`, `no-explicit-any`, `no-unsafe-type-assertion`, `consistent-type-imports`).
- **Biome (`pnpm format:check` / `pnpm format`)**: formatting and import sorting only.
- **Fallow (`pnpm check:fallow`)**: dead code, duplication, complexity/file length (`maxFileLines: 250` in `fallow.config.ts`), banned dependencies (`three` outside `@greyboxed/render-three`, Rapier outside `@greyboxed/sim`), and package barrel boundaries. Run `pnpm exec fallow explain <rule>` or `pnpm exec fallow --code-config allow guard <files>` for exact rules.
- **ast-grep (`pnpm check:ast`)**: structural bans in `packages/guardrails/rules/*.yml` (`any`, `as unknown as`, `Math.random()` in sim, `console.log`, browser globals in sim, native `<select>`, raw `AudioContext`).
- **Bundle budget (`pnpm build`)**: per-chunk JS size limits in `scripts/check-bundle-budget.ts`.
- **Determinism verifier (`pnpm check:determinism`)**: fast multi-seed 120-tick `SimulationWorld` + `ReplayRecorder` + `runReplay` hash check (`--json` emits machine-readable `{ ok, physicsRuntime, ticksPerSeed, seeds, elapsedMs }`).
- **Stryker (`pnpm test:mutation`)**: 90% mutation threshold on `@greyboxed/sim`.
- **Playwright (`pnpm test:e2e`)**: smoke test against both `local` and `worker` bridges.
- **Lefthook (`lefthook.yml`)**: pre-commit fast checks, pre-push `check:full`, commit-msg Conventional Commits.

Verify completion: `pnpm check:full` exits 0 with zero warnings.
