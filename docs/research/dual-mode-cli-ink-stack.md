# Evaluating Dual-Mode CLI Router + React Ink Stacks

> **Scope:** Primary-source comparison of CLI argument routers paired with React Ink (`ink@8.0.0` + `react@19.3.1`) on Node `v26.13.1` (`engines.node: ">=24"`) and TypeScript `7.1.2` (`erasableSyntaxOnly: true`, `strict: true`, `jsx: "react-jsx"`). All package facts were inspected directly from the npm registry and published tarballs on 2027-01-02.

## Verdict

| Stack                                          | Recommendation   | Primary Reason                                                                                                                                                                                            |
| ---------------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`node:util` `parseArgs` + lazy `ink@8.0.0`** | **Adopt**        | Zero router dependencies, strict unknown-flag rejection mapped cleanly to exit code `2`, zero implicit ANSI escapes, and zero `ink`/`react`/`yoga-layout` imports in Agent/CI JSON mode (`LOADED_UI=[]`). |
| `commander@15.1.0` + lazy `ink@8.0.0`          | Viable runner-up | Zero deps, pure ESM, mature subcommands, `.exitOverride()` + `.configureOutput()`, but adds 207 KB unpacked router code and imperative builder types.                                                     |
| `citty@0.2.2` + lazy `ink@8.0.0`               | Reject for now   | Inspected `dist/index.mjs`: parses with `strict: false` (silently ignores unknown flags), wraps errors in `cyan(...)` ANSI escapes, and exits `1` instead of `2` for usage errors.                        |
| `clipanion@4.0.0-rc.4` + lazy `ink@8.0.0`      | Reject           | Last published 2024-09-06 as an RC, dual CJS/ESM, pulls `typanion`, class-heavy ergonomics conflict with `erasableSyntaxOnly` expectations.                                                               |
| `pastel@4.0.1`                                 | Reject           | Hard-couples subcommand routing to Ink/React + `@inkjs/ui` + `commander@14` + `read-package-up` + `zod-validation-error`; cannot avoid loading Ink/React on `--json`.                                     |

## Primary-Source Package Comparison

| Package                   | Version      | Published  | Module Type     | Direct Deps      | Unpacked Size | Node Engine | Strict Unknown Flag / Exit `2`  | Zero-ANSI Errors                |
| ------------------------- | ------------ | ---------- | --------------- | ---------------- | ------------- | ----------- | ------------------------------- | ------------------------------- |
| `node:util` (`parseArgs`) | built-in     | Node 24–26 | core ESM        | `0`              | `0 KB`        | `>=20`      | Yes (`strict: true` throws)     | Yes                             |
| `commander`               | `15.1.0`     | 2026-11-07 | ESM             | `0`              | `207.1 KB`    | `>=22.12.0` | Yes (via `.exitOverride()`)     | Yes (with `.configureOutput()`) |
| `citty`                   | `0.2.2`      | 2026-04-01 | ESM             | `0`              | `34.6 KB`     | unspecified | No (`strict: false`, exits `1`) | No (`cyan(...)` in `CLIError`)  |
| `clipanion`               | `4.0.0-rc.4` | 2024-09-06 | dual CJS/ESM    | `1` (`typanion`) | `234.8 KB`    | unspecified | Partial (class validators)      | Configurable                    |
| `pastel`                  | `4.0.1`      | 2026-03-21 | ESM             | `6`              | `71.2 KB`     | `>=20`      | Delegates to `commander@14`     | No (renders via Ink)            |
| `ink`                     | `8.0.0`      | 2026-10-03 | ESM             | `23`             | `619.9 KB`    | `>=22`      | N/A (renderer only)             | N/A (lazy-loaded only in TTY)   |
| `react`                   | `19.3.1`     | 2026-10-14 | CJS/ESM exports | `0`              | `178.7 KB`    | `>=0.10.0`  | N/A (renderer only)             | N/A (lazy-loaded only in TTY)   |
| `@types/react`            | `19.3.4`     | 2026-12-14 | types only      | `1` (`csstype`)  | `408.5 KB`    | N/A         | N/A                             | N/A                             |

## Inspected Tarball Findings

- **`citty@0.2.2` (`package/dist/index.mjs`):**
  - Line 90 sets `strict: false`, so unknown flags like `--nope` are silently accepted instead of failing with usage exit code `2`.
  - Line 216 throws `new CLIError(\`Unknown command ${cyan(explicitName)}\`, "E_UNKNOWN_COMMAND")`, baking ANSI escape sequences into error strings.
  - Line 400 terminates with `process.exit(1)` rather than distinguishing usage errors (`2`) from runtime failures (`1`).
- **`ink@8.0.0` (`peerDependencies` / `peerDependenciesMeta`):**
  - Requires `react >=19.3.0`; `@types/react` and `react-devtools-core` are optional peers.
  - Uses `yoga-layout` (`~3.2.1`) and `react-reconciler` (`^0.34.0`); pure ESM (`"type": "module"`).
  - `render()` accepts `stdout?: NodeJS.WritableStream`, enabling mock `Writable` tests with zero `as` casts and `patchConsole: false` to avoid monkey-patching globals.
- **TypeScript `7.1.2` compilation:**
  - `tsc -p packages/cli/tsconfig.build.json` supports both `"jsx": "react-jsx"` and `"rewriteRelativeImportExtensions": true`, emitting standalone ESM `.js` + `.d.ts` directly to `dist/` with **zero extra bundler dependencies**.

## Measured Prototype Benchmarks (`packages/cli` on Node `v26.13.1`)

| Metric                                        | Measured Value                                             | Notes                                                        |
| --------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------ |
| `greyboxed --help --json` cold start          | **29.7 ms** median (28.7–33.2 ms)                          | 10 runs, exit `0`, `hasAnsi: false`                          |
| `greyboxed doctor --json` cold start          | **40.3 ms** median (39.5–44.6 ms)                          | 10 runs, all 6 workspace checks, exit `0`, `hasAnsi: false`  |
| `greyboxed build --dry-run --json` cold start | **30.2 ms** median (28.8–30.6 ms)                          | 10 runs, exit `0`, `hasAnsi: false`                          |
| `greyboxed bogus --json` cold start           | **28.6 ms** median (28.2–29.9 ms)                          | 3 runs, exit `2`, `hasAnsi: false`                           |
| `greyboxed doctor --human` cold start         | **223.3 ms** median (219.7–234.0 ms)                       | 5 runs, dynamic Ink v8 + React 19 + yoga-layout load         |
| Dynamic `import(".../ink-sink.js")`           | **107.8 ms**                                               | Paid only in interactive TTY / `--human` mode                |
| Ink render + unmount cycle                    | **27.5 ms**                                                | Full dashboard render over mock TTY `Writable`               |
| UI modules loaded in `--json` mode            | **`[]` (zero)**                                            | Verified via `node:module` `registerHooks` preload           |
| `create-greyboxed` minimal scaffold           | **9 files** (1 ms)                                         | Strictly `<10` files; `--with-examples` adds 2 starter files |
| `pnpm pack` tarball size                      | **15.20 KB** compressed / **58.49 KB** unpacked            | 36 files (`dist/`, `LICENSE`, `package.json`)                |
| Added workspace dependencies                  | **2 runtime** (`ink`, `react`), **1 dev** (`@types/react`) | +39 resolved lockfile packages (runtime), +3 (dev)           |

## Sources

- npm registry metadata (`npm view <pkg>`) for `ink@8.0.0`, `react@19.3.1`, `@types/react@19.3.4`, `citty@0.2.2`, `commander@15.1.0`, `clipanion@4.0.0-rc.4`, and `pastel@4.0.1`
- Published tarballs inspected directly: `citty-0.2.2.tgz` (`package/dist/index.mjs`) and `commander-15.1.0.tgz` (`package/lib/command.js`)
- Local prototype in `packages/cli/` verified with `node:module` `registerHooks`, `vitest`, `fallow`, `oxlint`, `biome`, `ast-grep`, and `typescript@7.1.2`
