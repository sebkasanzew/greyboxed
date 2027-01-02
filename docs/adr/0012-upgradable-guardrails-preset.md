# Adopt Hybrid Composable Presets and Unified Runner in `@greyboxed/guardrails`

`@greyboxed/guardrails` (`0.1.0`) packages both native tool presets (`oxlint.preset.json`, `biome.preset.json`, `tsconfig.preset.json`, `createFallowPreset()`, `createVitestPreset()`, and generalized `ast-grep` rules) and a unified programmatic/CLI tier runner (`runGuardrailTier()` / `greyboxed-guardrails`). All 8 canonical `ast-grep` rules live once in `packages/guardrails/rules/*.yml` with globs matching both monorepo (`packages/*`) and thin-consumer (`src/*`) layouts; root `sgconfig.yml` references `packages/guardrails/rules` directly.

`defineGuardrailsConfig()` enforces strict Zod validation and rejects silent weakening of core thresholds (`maxFileLines: 250`, duplication minimums, `disabledRules`) with `GuardrailPolicyError` unless an explicit override specifies `{ rule, reason, acknowledgeWeakening: true }`. Every active override is echoed in `TierReport.overrides` so future `doctor` checks and CI logs surface drift.

## Considered Options

- **Pure file-level `extends` configs only**: keeps native IDE/LSP integration, but cannot normalize JSON diagnostics for coding agents, cannot merge custom `extraRuleDirs` into `sgconfig.yml`, hits array-replacement limits in fallow's JSON `extends`, and allows silent weakening.
- **Unified runner only (single `greyboxed.config.ts`, no tool-native configs)**: minimizes config count to one file, but breaks editor LSP integration (TypeScript, Oxlint, Biome, Fallow) and diverges standalone CLI invocations from CI.

## Consequences

- Future guardrail rules (such as `no-native-select-*` and `no-raw-audio-context`) arrive automatically on `pnpm up @greyboxed/guardrails` with zero copied YAML or config files.
- Because `oxlint 1.100.0` does not support bare package specifiers in `.oxlintrc.json` `extends`, consumers reference `./node_modules/@greyboxed/guardrails/presets/oxlint.preset.json` (while Biome `2.6.12` and TypeScript `7.1.2` extend bare package specifiers directly).
- `packages/guardrails/sgconfig.yml` sits at the package root (outside `rules/`) because `ast-grep 0.51.4` parses every `.yml` file inside `ruleDirs` as a rule definition.
- `packages/guardrails` compiles `src/` to `dist/` (`dist/*.js` + `dist/*.d.ts`) via `tsc -p tsconfig.build.json` so Node 24/26 executes the package cleanly from `node_modules` without relying on native type-stripping inside `node_modules`.
- Consumers can extend rules (`extraRuleDirs`), fallow boundaries/entries, and bundle budgets without ejecting. Unconfigured optional checks (`determinism`, `assets:validate`, `bundle-budget`, `mutation`, `e2e`) are reported explicitly as `skip` rather than silently treated as passing.
- Detailed measurements and tool capability verification live in [upgradable-guardrails-preset.md](../research/upgradable-guardrails-preset.md).
