# `@greyboxed/cli`

Dual-mode CLI for `greyboxed` (`0.1.0`):

- **Human TTY mode**: React Ink v8 + React 19 interactive terminal dashboard (`--human` / `--tty`, default when `stdout.isTTY` and `CI` is unset).
- **Agent/CI JSON mode**: Deterministic zero-ANSI JSON envelope (`--json`) or streaming newline-delimited events (`--ndjson`), auto-selected when stdout is piped or `CI=true`. Never imports `ink`, `react`, or `yoga-layout`.

## Binaries

- `greyboxed dev [--dry-run]`
- `greyboxed build [--dry-run]`
- `greyboxed check [--fast|--full|--deep] [--dry-run]`
- `greyboxed assets <build|normalize|preview|optimize|validate> [--dry-run]`
- `greyboxed levels <compile|export> [--dry-run]`
- `greyboxed skills <sync|list|status> [--source <dir>] [--cwd <dir>] [--dry-run] [--force] [--prune] [--no-claude-symlink]`
- `greyboxed doctor [--cwd <path>]`
- `greyboxed create <app-name> [--dir <path>] [--with-examples] [--yes] [--dry-run]`
- `create-greyboxed <app-name> [--dir <path>] [--with-examples] [--yes] [--dry-run]`

## Exit Codes

- `0`: success
- `1`: check or runtime failure
- `2`: usage, flag, or config error
