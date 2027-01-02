# Upgradable Guardrails Preset Research

Primary-source evaluation of how to ship `greyboxed`'s guardrail stack (`oxlint`, `biome`, `fallow`, `ast-grep`, `vitest`, `typescript`, `playwright`, bundle budgets, and determinism verification) as an upgradable `@greyboxed/guardrails` (`0.1.0`) package that thin consumer projects inherit without copying configs or silently weakening core checks.

## 1. Installed Tool Capabilities (Primary-Source Verification)

Verified directly against local CLI `--help`, bundled JSON schemas, and isolated `pnpm pack` tarball installation on Node `v26.13.1` / pnpm `12.31.0`:

| Tool               | Installed Version                        | Native Inheritance Mechanism                                                                                       | Structured JSON Output                                                                                                  | Verified Gotchas / Constraints                                                                                                                                                                                                                                                                                             |
| ------------------ | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `oxlint`           | `1.100.0` (+ `oxlint-tsgolint@7.1.2000`) | `.oxlintrc.json` `extends: string[]` (relative file paths); `oxlint.config.ts` `extends: OxlintConfig[]`           | `-f json` (1-indexed `labels[0].span.line`)                                                                             | Bare package specifiers in `.oxlintrc.json` `extends` are **unsupported** (verified empirically); use `./node_modules/@greyboxed/guardrails/presets/oxlint.preset.json` or JS/TS config import.                                                                                                                            |
| `@biomejs/biome`   | `2.6.12`                                 | `biome.json` `extends: ["@greyboxed/guardrails/biome"]` (supports relative paths AND installed package specifiers) | `--reporter=json` (0-indexed `location.start.line`; prints experimental notice on stderr)                               | `vcs.useIgnoreFile: true` causes Biome to fail with exit code `1` and zero JSON diagnostics if `.gitignore` is absent in the project root.                                                                                                                                                                                 |
| `fallow`           | `4.1.0`                                  | `extends` (`relative`, `npm:<pkg>`, `https://`) OR `fallow.config.ts` importing `createFallowPreset()`             | `-f json --quiet --fail-on-findings` (`kind: "combined"` includes `dead_code`, `duplication`, `health`, `architecture`) | In `extends`, **arrays and scalars replace parent values** (from `node_modules/fallow/schema.json`). JS/TS configs require `--code-config allow` and `fallow` installed in consumer `devDependencies`. `bannedDependencies.*.allowWorkspaces` warns if monorepo workspace names do not exist in a single-package consumer. |
| `@ast-grep/cli`    | `0.51.4`                                 | `sgconfig.yml` `ruleDirs: [...]` (supports multiple dirs including `node_modules/@greyboxed/guardrails/rules`)     | `--json=compact` (0-indexed `range.start.line`)                                                                         | `sgconfig.yml` **must not** live inside a `ruleDirs` folder (ast-grep tries to parse every `.yml` in `ruleDirs` as a rule). `files` globs match relative to scan `cwd`.                                                                                                                                                    |
| `typescript`       | `7.1.2`                                  | `tsconfig.json` `extends: "@greyboxed/guardrails/tsconfig"`                                                        | `--pretty false` line-oriented output                                                                                   | Supports `erasableSyntaxOnly`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`.                                                                                                                                                                                                           |
| `vitest`           | `5.1.2`                                  | `vitest.config.ts` calling `createVitestPreset()` or `mergeConfig()`                                               | `--reporter=json` (writes to `.vitest/json/output.json` unless `--outputFile` is passed)                                | `run --passWithNoTests --reporter=dot` is fastest for tier checks.                                                                                                                                                                                                                                                         |
| `@playwright/test` | `1.66.1`                                 | `playwright.config.ts` / `-c <config>`                                                                             | `--reporter=json`                                                                                                       | Reserved for `deep` tier; skipped honestly when consumer has no `playwright.config.ts`.                                                                                                                                                                                                                                    |

Sources:

- `node_modules/oxlint/configuration_schema.json` (`extends` property description)
- `node_modules/@biomejs/biome/configuration_schema.json` (`extends` property description)
- `node_modules/fallow/schema.json` (`extends`, `sealed`, `minimumVersion`)
- `node_modules/fallow/config.mjs` (`defineConfig`)
- Local CLI outputs from `oxlint`, `biome`, `fallow`, `ast-grep`, `vitest`, `tsc`, and `playwright`

## 2. Design Comparison

### Design A: Pure File-Level `extends` Configs Only

Each consumer commits thin native configs (`tsconfig.json`, `.oxlintrc.json`, `biome.json`, `.fallowrc.json`, `sgconfig.yml`) extending `@greyboxed/guardrails/*`.

- **Strengths**: Zero custom runner; IDE LSPs (TypeScript, Oxlint, Biome, Fallow) read native configs directly; standard ecosystem ergonomics.
- **Weaknesses**: No single JSON diagnostic format for coding agents; cannot merge `extraRuleDirs` into `sgconfig.yml` automatically without editing consumer files; fallow JSON `extends` replaces arrays instead of composing them; nothing prevents a consumer from silently overriding `maxFileLines: 999` or disabling `no-explicit-any` without surfacing drift; cannot orchestrate `determinism`, `assets:validate`, or `bundle-budget`.

### Design B: Single Unified Runner Only (`greyboxed.config.ts`, No Tool Configs)

Consumers maintain only one `greyboxed.config.ts` and invoke `greyboxed check --tier fast|full|deep`. All tool configs stay hidden inside `node_modules`.

- **Strengths**: Minimal consumer config count (1 file); single agent-friendly JSON report; anti-weakening enforced centrally; zero exposed tool quirks (e.g., oxlint relative-path `extends`).
- **Weaknesses**: Breaks editor/IDE integration (TypeScript Language Server, Biome extension, Oxlint LSP, Fallow LSP all look for their native root config files); standalone `pnpm exec oxlint` or `ast-grep scan` stops matching CI unless mirrored or generated.

### Design C (Selected): Hybrid Composable Presets + Unified Guardrail Runner

Ship native composable presets (`oxlint.preset.json`, `biome.preset.json`, `tsconfig.preset.json`, `createFallowPreset()`, `createVitestPreset()`, and generalized `rules/*.yml`) **plus** `defineGuardrailsConfig()` (strict Zod + anti-weakening policy) and `runGuardrailTier({ tier, cwd, config })` emitting normalized JSON diagnostics.

- **Strengths**:
  - IDEs and standalone CLIs work natively out of the box via thin root configs.
  - Agents call one command (`greyboxed-guardrails --tier fast|full|deep --json`) for structured `{ tool, rule, file, line, severity, message }` diagnostics.
  - New rules (like `no-native-select-*` and `no-raw-audio-context`) arrive automatically on `pnpm up @greyboxed/guardrails` because consumers reference packaged rule/preset files rather than copying them.
  - Consumers extend without ejecting via `extraRuleDirs`, `extraFallowZones`, `extraFallowRules`, `extraFallowEntries`, and `bundleBudgets`.
  - Silent weakening throws `GuardrailPolicyError` unless recorded in `overrides` with `{ rule, reason, acknowledgeWeakening: true }`, which is surfaced in every `TierReport.overrides`.
- **Trade-offs**: Consumers keep 5–6 tiny wrapper config files (1–5 lines each) alongside optional `greyboxed.guardrails` config. In exchange, both IDE diagnostics and CI/agent JSON reports stay strictly aligned.

## 3. Single-Source Generalized `ast-grep` Rules

All 8 canonical rules live once in `packages/guardrails/rules/*.yml`, with `packages/guardrails/sgconfig.yml` at the package root (`ruleDirs: [rules]`). Root `sgconfig.yml` points to `packages/guardrails/rules`. No YAML files are duplicated.

| Rule                        | Monorepo Globs                                                                                                         | Thin-Consumer Globs                                                 |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `no-browser-globals-in-sim` | `packages/sim/src/**/*.ts`                                                                                             | `src/sim/**/*.ts`                                                   |
| `no-math-random-in-sim`     | `packages/sim/src/**/*.ts`                                                                                             | `src/sim/**/*.ts`                                                   |
| `no-console-log-in-src`     | `packages/*/src/**/*.ts`                                                                                               | `src/**/*.ts`                                                       |
| `no-double-cast`            | `packages/*/src/**/*.ts`, `packages/*/tests/**/*.ts`, `packages/contracts/testing/**/*.ts`, `packages/app/e2e/**/*.ts` | `src/**/*.ts`, `tests/**/*.ts`, `e2e/**/*.ts`                       |
| `no-explicit-any`           | `packages/*/src/**/*.ts`, `packages/*/tests/**/*.ts`, `packages/contracts/testing/**/*.ts`, `packages/app/e2e/**/*.ts` | `src/**/*.ts`, `tests/**/*.ts`, `e2e/**/*.ts`                       |
| `no-native-select-html`     | `packages/app/**/*.html`                                                                                               | `*.html`, `src/**/*.html`, `examples/**/*.html`, `public/**/*.html` |
| `no-native-select-ts`       | `packages/app/src/**/*.ts`, `packages/app/examples/**/*.ts`                                                            | `src/**/*.ts`, `examples/**/*.ts`                                   |
| `no-raw-audio-context`      | `packages/**/*.ts` (ignores `packages/app/src/audio/audio-context-like.ts`)                                            | `src/**/*.ts` (ignores `src/audio/audio-context-like.ts`)           |

## 4. Isolated Tarball Consumer Measurements

Packed via `pnpm --filter @greyboxed/guardrails pack` and installed as `file:.../greyboxed-guardrails-0.1.0.tgz` into `/tmp/greyboxed-ws2-consumer` (no workspace symlinks):

- **Tarball size**: `12.18 KB` (`34` files)
- **Unpacked size**: `48.43 KB`
- **Install time** (pnpm store warm): `348 ms`
- **Consumer config files**: `6` tiny files (`tsconfig.json`, `.oxlintrc.json`, `biome.json`, `fallow.config.ts`, `vitest.config.ts`, `sgconfig.yml`)

| Check                            | Clean Consumer (Cold) | Dirty Consumer (Warm) | Caught Violations                                                     |
| -------------------------------- | --------------------: | --------------------: | --------------------------------------------------------------------- |
| `typecheck` (`tsc`)              |              `392 ms` |               `86 ms` | Pass (types valid)                                                    |
| `lint` (`oxlint --type-aware`)   |              `567 ms` |              `124 ms` | `typescript(no-explicit-any)`, `typescript(no-unsafe-type-assertion)` |
| `format` (`biome check`)         |               `48 ms` |               `61 ms` | Pass (formatted)                                                      |
| `test` (`vitest run`)            |              `737 ms` |              `212 ms` | Pass (`1/1` test)                                                     |
| `fallow` (`--code-config allow`) |              `825 ms` |              `205 ms` | `long-file` (260 LOC > 250)                                           |
| `ast-grep` (`scan`)              |              `557 ms` |               `21 ms` | All 8/8 rules caught                                                  |
| `determinism`                    |         `0 ms` (skip) |         `0 ms` (skip) | Skipped (no command configured)                                       |
| `assets:validate`                |         `0 ms` (skip) |         `0 ms` (skip) | Skipped (no command configured)                                       |
| `bundle-budget`                  |         `0 ms` (skip) |         `0 ms` (skip) | Skipped (no budgets configured)                                       |
| **Total (`--tier full`)**        |         **`3128 ms`** |          **`711 ms`** | **100% expected catches**                                             |

## 5. Follow-Ups for Wave 2

1. Add a `mode: "consumer" | "monorepo"` option (or consumer-friendly `bannedDependencies`) to `createFallowPreset()` to eliminate the benign `allowWorkspaces` selector warnings on single-package consumers.
2. Add config-file auto-loading (e.g., `greyboxed.guardrails.ts`) in `dist/cli.js` so CLI users pass custom `extraRuleDirs`, `bundleBudgets`, and `overrides` without wrapping `runGuardrailTier()`.
3. Ship `oxlint.preset.ts` (or re-export JS object) alongside `oxlint.preset.json` for consumers preferring `oxlint.config.ts` bare package imports over `./node_modules/...`.
4. Decide whether root `.oxlintrc.json`, `biome.json`, `tsconfig.base.json`, and `fallow.config.ts` should migrate to consume `@greyboxed/guardrails` directly once published or during Wave 2.
