# Evaluating `0.x` Upgrade & Codemod Runner Architectures

> **Scope:** Primary-source comparison of codemod execution stacks for `greyboxed upgrade` (`@greyboxed/cli`) on Node `v26.13.1` (`engines.node: ">=24"`), pnpm `12.31.0`, and TypeScript `7.1.2` (`erasableSyntaxOnly: true`, `strict: true`, `noUncheckedIndexedAccess: true`). All npm package facts were inspected directly from `npm view <pkg>` on 2027-01-02; benchmarks were measured against the compiled `packages/cli/dist/bin/greyboxed.js` binary on a 20-file legacy fixture.

## Verdict

| Architecture                                                                          | Recommendation         | Primary Reason                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Zero-bloat typed migration registry + deterministic token scanner + built-in diff** | **Adopt**              | `0` added npm dependencies, **40.2 ms** cold-start preview on 20 files (`LOADED_UI=[]`), full TypeScript 7 syntax compatibility, exact quote/comment/formatting preservation, and strict `CliEvent` JSON output. |
| `jscodeshift@17.4.1` + `@babel/parser` / `recast`                                     | Defer until AST needed | Pulls 18 direct runtime deps (`@babel/core`, `@babel/parser`, `@babel/register`, `flow-parser`, `recast`, `write-file-atomic`, etc.), 1.62 MB unpacked just at top level, Babel parser lags TS 7 syntax.         |
| `ts-morph@29.1.1`                                                                     | Reject for CLI runner  | 2.54 MB unpacked plus full TypeScript compiler host overhead (`@ts-morph/common`, `code-block-writer`); heavy startup cost for deterministic import/config migrations.                                           |
| `oxc-parser@0.165.1` + `diff@10.0.1`                                                  | Future escape hatch    | Fast Rust-based parser (3.43 MB unpacked native bindings), but read-only AST without built-in format-preserving printer; `diff@10.0.1` adds 822 KB unpacked vs our 205-line bounded-LCS unified diff generator.  |

## Primary-Source Package Comparison

| Package       | Version   | Published  | Direct Deps | Unpacked Size | Node Engine          | Key Risk / Trade-off                                                                                                     |
| ------------- | --------- | ---------- | ----------- | ------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `jscodeshift` | `17.4.1`  | 2026-12-07 | `18`        | `1.62 MB`     | `>=16`               | Heavy Babel/Flow/recast graph + `@babel/preset-env` peer; Babel parser can lag TypeScript 7 syntax; prints own TTY logs. |
| `ts-morph`    | `29.1.1`  | 2026-12-25 | `2`         | `2.54 MB`     | unspecified          | High memory/startup overhead; couples upgrades to TypeScript 6 compiler API rather than standalone CLI binary.           |
| `recast`      | `0.25.6`  | 2027-01-01 | `5`         | `419 KB`      | `>=22`               | Requires external parser (`acorn` peer / Babel) and AST type maintenance; overkill for targeted specifier rewrites.      |
| `oxc-parser`  | `0.165.1` | 2026-12-28 | `1`         | `3.43 MB`     | `^20.19.0 \|\| >=22` | Native platform binaries bloat install/pack size; still requires span-patching printer for formatting preservation.      |
| `diff`        | `10.0.1`  | 2026-12-23 | `0`         | `822 KB`      | unspecified          | Pure JS, zero deps, but 822 KB unpacked to emit standard unified diffs achievable in ~200 lines of strict TS.            |
| **Built-in**  | `0.1.0`   | in-repo    | **`0`**     | `~30 KB`      | `>=24`               | Token scanner handles comments/strings/quotes/multiline imports; bounded-LCS diff prevents O(N^2) blowups on large text. |

## Design Trade-offs

1. **Token-span rewriting vs full AST round-trip:**
   - Our deterministic JS/TS scanner (`packages/cli/src/commands/upgrade-transforms.ts`) tracks `//` line comments, `/* ... */` block comments, quoted strings, template literals, identifiers, and punctuation.
   - Rewrites apply **by byte span from right to left**, preserving exact indentation, single vs double quotes, multiline imports, semicolons, comments, and unfamiliar TypeScript 7 syntax without reprinting the entire file.
   - For `greyboxed.config.ts`, balanced-brace matching wraps raw `export default { ... }` object literals in `defineConfig(...)` while keeping nested objects, comments, and field ordering intact.
   - Limitation: complex semantic refactors (e.g., cross-file symbol renaming or type-directed call-site rewrites) should revisit `oxc-parser` span-patching or a dedicated optional codemod plugin package rather than expanding regex/token heuristics.
2. **Safety & Determinism:**
   - Preview (`dryRun: true`) is the default: running `greyboxed upgrade` never touches disk and emits complete unified diff hunks in both `--json` and `--human` modes.
   - `--apply` checks `git status --porcelain` when inside a git worktree and exits `1` with actionable remediation unless `--allow-dirty` is passed (non-git directories are permitted).
   - Advisory migrations (`automated: false`), such as `rapier-runtime-replay-audit`, never mutate golden `*.replay.json` files — they emit file-scoped findings and regeneration instructions.
   - Unknown `--only <id>` or conflicting `--apply --dry-run` exits `2` (`EXIT_USAGE`).
3. **Bounded-memory unified diff (`upgrade-diff.ts`):**
   - Strips common prefix/suffix lines first, then computes an `Int32Array` LCS edit script when `beforeCore.length * afterCore.length <= 160_000`; larger changed regions fall back cleanly to a single replacement hunk so worst-case latency and memory stay bounded.

## Measured Benchmarks (`packages/cli/dist/bin/greyboxed.js` on Node `v26.13.1`)

Fixture: `/tmp/greyboxed-ws6-bench-*` containing 20 legacy TypeScript files (static, type, dynamic, and re-export imports), a legacy `package.json` without `greyboxed.config.ts`, and 1 mismatched `replays/golden.replay.json` (`physicsRuntime.version: "0.19.0"` vs target `"0.21.0"`).

| Command                                              | Measured Time                             | Exit Code | Side Effects / Result                                              |
| ---------------------------------------------------- | ----------------------------------------- | --------- | ------------------------------------------------------------------ |
| `greyboxed upgrade --cwd <tmp> --json` (preview)     | **40.2 ms** median (39.3–47.3 ms, n=7)    | `0`       | `0` writes, `21` file diffs, `1` manual advisory, `hasAnsi: false` |
| `greyboxed upgrade --cwd <tmp> --human` (Ink TTY)    | **262.9 ms** median (259.9–272.6 ms, n=5) | `0`       | Lazy-loads Ink v8 + React 19 dashboard                             |
| `greyboxed upgrade --cwd <tmp> --apply --json`       | **48.9 ms** (n=1)                         | `0`       | `applied: 21`, `skipped: 0`, `manualRequired: 1`                   |
| `greyboxed upgrade --apply --json` (2nd run)         | **51.2 ms** (n=1)                         | `0`       | `applied: 0`, `fileChanges: 0`, `manualRequired: 1` (idempotent)   |
| UI modules loaded in `--json` mode (`registerHooks`) | **`[]` (zero)**                           | —         | Verified `ink`, `react`, and `yoga-layout` never resolved          |

## Sources

- npm registry metadata (`npm view <pkg>`) for `jscodeshift@17.4.1`, `ts-morph@29.1.1`, `recast@0.25.6`, `oxc-parser@0.165.1`, and `diff@10.0.1`
- Repo physics runtime pin: `packages/sim/src/rapier-runtime.ts` (`id: "rapier3d-deterministic"`, `version: "0.21.0"`)
- Replay schema contract: `packages/contracts/src/schemas.ts` (`ReplayHeaderSchema.physicsRuntime`)
- Existing dual-mode CLI architecture: `docs/adr/0013-dual-mode-cli-ink-and-json.md`
