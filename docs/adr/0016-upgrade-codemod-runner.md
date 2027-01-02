# Zero-Bloat `greyboxed upgrade` Codemod Runner

`greyboxed upgrade` uses a typed `CodemodDefinition` registry (`packages/cli/src/commands/upgrade-registry.ts`), deterministic span-preserving JS/TS source transforms (`upgrade-transforms.ts`), and a built-in bounded-LCS unified diff generator (`upgrade-diff.ts`) with **zero added npm dependencies**.

It plugs directly into `@greyboxed/cli`'s dual-mode `CliEvent` stream (`step:start`, `step:done`, `diagnostic`, `summary`) so human TTY users get a React Ink v8 dashboard while agents and CI receive deterministic zero-ANSI JSON/NDJSON envelopes without loading `ink`, `react`, or `yoga-layout` (`LOADED_UI=[]`).

## Decision Details

- **Safe preview by default:** Without `--apply`, `runUpgrade()` runs with `dryRun: true`, performs zero disk writes, and emits structured `fileChanges` containing full unified diffs (`--- /dev/null` for newly created files, `--- a/<path>` / `+++ b/<path>` for modifications).
- **Explicit `--apply` with git dirty guard:** Applying writes checks `git status --porcelain` when inside a git worktree and refuses to mutate files (exit `1` with actionable remediation) unless `--allow-dirty` is provided. Non-git directories remain allowed.
- **Strict `--only` validation:** Passing an unknown codemod ID to `--only` or combining `--apply` with `--dry-run` exits `2` (`EXIT_USAGE`).
- **Initial `0.x` migration registry:**
  1. `template-to-umbrella-imports` (`0.0.x -> 0.1.0`, `breaking`, `automated: true`): rewrites `@greyboxed/contracts`, `@greyboxed/sim`, `@greyboxed/render-three`, and `@greyboxed/contracts/testing` imports/re-exports/side-effect/dynamic imports to `greyboxed/*` subpaths while preserving quotes, multiline formatting, comments, strings, and unrelated scoped packages.
  2. `legacy-config-to-define-config` (`0.0.x -> 0.1.0`, `breaking`, `automated: true`): creates `greyboxed.config.ts` with `defineConfig({ id, appName })` inferred from `package.json` when missing, or wraps a raw `export default { ... }` object literal in `defineConfig(...)` while keeping existing fields and comments intact.
  3. `rapier-runtime-replay-audit` (`0.1.x -> 0.2.0`, `advisory`, `automated: false`): audits `*.replay.json` files for `physicsRuntime.version` mismatches against the target runtime (`0.21.0` default from `packages/sim/src/rapier-runtime.ts`) and reports exact paths and regeneration guidance without mutating golden replays.

## Considered Options

- **`jscodeshift@17.4.1` / Babel AST pipeline:** Adds 18 direct dependencies (1.62 MB unpacked top level, including `@babel/core`, `@babel/parser`, `recast`, `flow-parser`), risks lagging TypeScript 7 syntax, and increases cold-start latency for agents.
- **`ts-morph@29.1.1`:** Adds 2.54 MB unpacked plus full compiler-host overhead for straightforward specifier/config migrations.
- **`oxc-parser@0.165.1` + `diff@10.0.1`:** Viable future escape hatch if semantic cross-file AST codemods emerge, but adds 4.25 MB unpacked native/JS dependencies today without being needed by the initial `0.x` migrations.

See [`docs/research/upgrade-codemod-runner.md`](../research/upgrade-codemod-runner.md) for primary-source package metrics and benchmarks.

## Consequences

- Agent/CI preview runs in **40.2 ms** median on a 20-file legacy fixture with zero ANSI codes and zero Ink/React imports; apply completes in **48.9 ms** and second-run idempotency reports `applied: 0`, `fileChanges: 0`.
- All new CLI modules stay strictly inside Fallow's `cli` zone (`allow: []`), under 250 LOC per file, with zero dead code, duplication, or complexity threshold findings.
- Future breaking migrations that require type-directed or cross-module AST rewrites should be introduced as an optional codemod plugin package (e.g., backed by `oxc-parser`) rather than growing token-level heuristics.
