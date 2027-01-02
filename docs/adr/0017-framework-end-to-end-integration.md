# End-to-end integration of `greyboxed@0.1.0`, `create-greyboxed`, and consumer-mode guardrails

Wave 2 integrates the four Wave 1 deliverables (`rfc/framework-package-topology`, `feat/greyboxed-cli-ink`, `feat/npm-release-pipeline`, and `feat/upgradable-guardrails-preset`) into a single runnable, tarball-verified end-to-end flow:

- **`greyboxed@0.1.0` umbrella tarball** (`scripts/pack-framework-prototype.ts` + `scripts/lib/framework-pack-manifest.ts`) packages:
  - Framework ESM bundles (`dist/*.js`, `dist/chunks/*`) with boundary-verified isolation (`three` absent from `contracts`/`sim`, Rapier absent from `contracts`/`render-three`).
  - Rewritten NodeNext-compatible `.d.ts` declarations under `dist/types/` (extensionless relative imports, including `import("./foo")` type queries, rewritten to `.js` so `attw --profile esm-only` passes cleanly).
  - Compiled `@greyboxed/guardrails` under `dist/guardrails/`, presets under `presets/`, 8 generalized `ast-grep` rules under `rules/`, and `sgconfig.yml`, exposed via `greyboxed/guardrails`, `greyboxed/guardrails/fallow`, `greyboxed/guardrails/vitest`, `greyboxed/guardrails/oxlint`, `greyboxed/guardrails/biome`, `greyboxed/guardrails/tsconfig`, `greyboxed/guardrails/rules`, and `greyboxed/guardrails/rules/*`.
  - Compiled `greyboxed` CLI binary at `dist/bin/greyboxed.js` (`0o755`, shebang) with `ink@8.0.0` and `react@19.3.1` declared as runtime dependencies while remaining lazy-loaded so `--json` mode never loads React/Ink.
  - OIDC provenance metadata (`license: "MIT"`, exact `repository.url: "git+https://github.com/sebkasanzew/greyboxed.git"`) and zero `workspace:*` references.
- **Standalone `create-greyboxed@0.1.0`** (`packages/create-greyboxed`, workspace `@greyboxed/create`) bundles `@greyboxed/cli`'s scaffolder with Vite 8 (zero duplicated scaffold templates, `ink`/`react` external & lazy-loaded) and uses `realpathSync` for direct-execution detection so it works across macOS `/tmp` → `/private/tmp` and `.bin` symlinks.
- **Upgraded thin consumer scaffold** (`packages/cli/src/commands/scaffold.ts`) writes exactly **10 files** targeting `greyboxed@0.1.0` (`package.json`, `greyboxed.config.ts`, `vite.config.ts`, `tsconfig.json`, `biome.json`, `fallow.config.ts`, `index.html`, `.gitignore`, `src/sim/rules.ts`, `src/main.ts`). `src/main.ts` wires `greyboxed/contracts`, `greyboxed/sim`, and `greyboxed/render-three`; `oxlint` config is omitted because `oxlint@1.100.0` cannot extend bare package specifiers and `greyboxed check` passes `-c <packaged>/presets/oxlint.preset.json`.
- **Consumer-mode `greyboxed doctor` and `greyboxed check`** share `isThinConsumerApp(cwd)` (`greyboxed.config.ts` present and `packages/app` absent):
  - `doctor` validates Node `>=24`, pnpm, installed `greyboxed` version, consumer config files, and packaged guardrail presets.
  - `check` dynamically loads the bundled `dist/guardrails/index.js` (falling back to `@greyboxed/guardrails` inside the monorepo), runs `runGuardrailTier`, and emits structured zero-ANSI `CliEvent` diagnostics including rule IDs such as `no-math-random-in-sim`.
- **Guardrail preset path resolution** (`packages/guardrails/src/paths.ts`) walks upward to locate `presets/oxlint.preset.json`, working identically from `@greyboxed/guardrails/dist/` and `node_modules/greyboxed/dist/guardrails/`.
- **Duplication removal**: `packages/guardrails/src/runner/exec.ts` and `scripts/pack-framework-prototype.ts` use `node:child_process` `execFile` instead of duplicating `spawn` stdout/stderr buffering.
- **Isolated E2E verification** (`pnpm framework:e2e`, `scripts/e2e-create-greyboxed.ts`) packs both tarballs into `/tmp/greyboxed-ws7-*`, runs `publint --strict` and `attw --profile esm-only` on both, scaffolds a 10-file app with the packed `create-greyboxed` bin, installs `greyboxed-0.1.0.tgz` with `pnpm install --ignore-workspace`, runs `doctor`, `check --fast`, `check --full`, a negative `Math.random()` guardrail check, Vite 8 `build`, and a 60-tick headless Rapier3D replay verification, then cleans up `/tmp/greyboxed-ws7-*`.

## Considered Options

- **Keep multi-package `@greyboxed/*` consumer installs**: rejected per [ADR 0011](0011-framework-package-topology.md); single-line `greyboxed` upgrades eliminate version skew and peer duplication.
- **Duplicate scaffold templates in `packages/create-greyboxed`**: rejected; bundling `@greyboxed/cli` keeps one source of truth.
- **Use `pnpm.onlyBuiltDependencies` in consumer `package.json`**: verified rejected by `pnpm@12.31.0` (which ignores the `pnpm` field in `package.json` in favor of `pnpm-workspace.yaml` `allowBuilds` or `--allow-build`).

## Consequences

- `greyboxed-0.1.0.tgz` (243.8 KB tarball, 1068.2 KB unpacked, 160 files) and `create-greyboxed-0.1.0.tgz` (11.5 KB tarball, 39.9 KB unpacked, 4 files) both pass `publint --strict`, `attw --profile esm-only`, and carry zero `workspace:*` refs.
- Every guardrail runs out-of-the-box in an isolated consumer app via `greyboxed check --fast|--full` (excluding the `./guardrails/rules` YAML config export from `attw`, since TypeScript cannot resolve `.yml` as a module).
- **Open decision**: `pnpm@12` requires approving `@ast-grep/cli`'s build script via `--allow-build=@ast-grep/cli` or a `pnpm-workspace.yaml` (`allowBuilds: { "@ast-grep/cli": true }`), which would be an 11th scaffolded file unless another file is removed or `pnpm` approval is handled post-scaffold.
- **Open decision**: `greyboxed/guardrails/rules` (`sgconfig.yml`) is intentionally excluded from `attw` checks as a non-JS/TS/JSON config export; confirm whether to keep `./guardrails/rules` as a subpath export or resolve it only through `resolvePackagedPresetPaths()`.
