# `@greyboxed/cli`

Dual-mode CLI for `greyboxed` (`0.1.0`):

- **Human TTY mode**: React Ink v8 + React 19 interactive terminal dashboard (`--human` / `--tty`, default when `stdout.isTTY` and `CI` is unset).
- **Agent/CI JSON mode**: Deterministic zero-ANSI JSON envelope (`--json`) or streaming newline-delimited events (`--ndjson`), auto-selected when stdout is piped or `CI=true`. Never imports `ink`, `react`, or `yoga-layout`.

## Binaries

Short alias: **`gb`** is equivalent to `greyboxed` for every command (e.g., `gb dev`, `gb check --json`, `gb doctor`).

- `greyboxed dev [--dry-run]` (or `gb dev`)
- `greyboxed build [--dry-run]` (or `gb build`)
- `greyboxed check [--fast|--full|--deep] [--dry-run]` (or `gb check`)
- `greyboxed assets <build|normalize|preview|optimize|validate> [--dry-run]`
- `greyboxed levels <compile|export> [--dry-run]`
- `greyboxed doctor [--cwd <path>]`
- `greyboxed skills <sync|list|status>`
- `greyboxed upgrade [--apply|--dry-run]`
- `greyboxed create <app-name> [--dir <path>] [--with-examples] [--yes] [--dry-run]`
- `create-greyboxed <app-name> [--dir <path>] [--with-examples] [--yes] [--dry-run]`

## Exit Codes

- `0`: success
- `1`: check or runtime failure
- `2`: usage, flag, or config error
