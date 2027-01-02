# Adopt Dual-Mode CLI (`node:util` `parseArgs` + Lazy React Ink v8)

`@greyboxed/cli` (`greyboxed` and `create-greyboxed` binaries) uses Node's built-in `node:util` `parseArgs` (`strict: true`) for argument parsing and emits a single typed `CliEvent` stream (`step:start`, `step:update`, `step:done`, `diagnostic`, `summary`) to one of two sinks selected by `detectOutputMode()`:

1. **Agent/CI JSON mode** (default when `!process.stdout.isTTY`, `--json`, `--ndjson`, or `CI=true`/`1`): writes deterministic zero-ANSI JSON (`--json` envelope or `--ndjson` event lines) with stable exit codes (`0` ok, `1` failure, `2` usage/config error). Never imports `ink`, `react`, or `yoga-layout` (verified via `node:module` `registerHooks`: `LOADED_UI=[]`).
2. **Human TTY mode** (default when `process.stdout.isTTY` without CI/JSON flags, or forced with `--human`/`--tty`): dynamically imports `src/tui/ink-sink.tsx` via `await import(...)` and renders a live React Ink v8 (`ink@8.0.0` + `react@19.3.1`) dashboard.

Compilation uses TypeScript `7.1.2` directly (`"jsx": "react-jsx"` and `"rewriteRelativeImportExtensions": true`) into `packages/cli/dist/` with zero bundler dependencies.

## Considered Options

- **`citty@0.2.2` + lazy Ink**: pure ESM with zero dependencies, but source inspection showed `strict: false` (ignores unknown flags), `cyan(...)` ANSI escapes in thrown `CLIError` messages, and exit code `1` for usage errors instead of `2`.
- **`commander@15.1.0` + lazy Ink**: zero dependencies and solid `.exitOverride()` / `.configureOutput()` support, but adds 207 KB unpacked code and imperative builder types for a small 7-command surface.
- **`pastel@4.0.1`**: couples subcommand routing directly to React Ink, `@inkjs/ui`, and `commander@14`, preventing lazy UI loading and violating the zero-Ink Agent/CI requirement.
- **`clipanion@4.0.0-rc.4`**: stale RC (Sep 2024), dual CJS/ESM, pulls `typanion`, and uses class-heavy patterns poorly aligned with `erasableSyntaxOnly`.

See [`docs/research/dual-mode-cli-ink-stack.md`](../research/dual-mode-cli-ink-stack.md) for full comparison data and measured benchmarks.

## Consequences

- Agent/CI invocations start in **29.7 ms** median (`--help --json`) and **40.3 ms** (`doctor --json`) versus **223.3 ms** in Human TTY Ink mode — **7.5× faster** with guaranteed zero ANSI escape codes and zero interactive prompts.
- Adding `ink@8.0.0` + `react@19.3.1` resolves 39 transitive packages in `pnpm-lock.yaml` (zero lifecycle build scripts required), while `@greyboxed/cli` itself packs to **15.20 KB** compressed (**58.49 KB** unpacked).
- All CLI sources stay strictly isolated in Fallow's `cli` zone (`allow: []`), so `three`, Rapier, and runtime app packages never leak into the CLI binary.
- Root `tsconfig.json` excludes `packages/cli/tests/**/*.ts` so React JSX types stay scoped exclusively to `packages/cli/tsconfig.json` (which `scripts/typecheck.ts` discovers and checks automatically).
- Open packaging decision for `0.1.0`: publish an unscoped `create-greyboxed` wrapper package if `pnpm create greyboxed` / `npm create greyboxed` UX is desired alongside `@greyboxed/cli`.
