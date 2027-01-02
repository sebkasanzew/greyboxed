import { parseArgs } from "node:util";
import { EXIT_USAGE, type ExitCode } from "./events.ts";

export type CheckProfile = "fast" | "full" | "deep";
export type AssetAction = "build" | "normalize" | "preview" | "optimize" | "validate";
export type LevelAction = "compile" | "export";

export const ASSET_ACTIONS: readonly AssetAction[] = [
  "build",
  "normalize",
  "preview",
  "optimize",
  "validate",
];
export const LEVEL_ACTIONS: readonly LevelAction[] = ["compile", "export"];

export const CLI_VERSION = "0.1.0";

export const HELP_COMMANDS = [
  { name: "dev", description: "Start the greyboxed app dev server" },
  { name: "build", description: "Build @greyboxed/app and verify bundle budgets" },
  { name: "check", description: "Run verification suite (--fast | --full | --deep)" },
  { name: "assets", description: `Asset pipeline (${ASSET_ACTIONS.join(" | ")})` },
  { name: "levels", description: `Level pipeline (${LEVEL_ACTIONS.join(" | ")})` },
  { name: "skills", description: "Sync, list, or check agent skills (sync | list | status)" },
  { name: "doctor", description: "Check Node, pnpm, config, guardrails, assets, and deps" },
  { name: "create", description: "Scaffold a minimal thin consumer app" },
] as const;

export const MAIN_USAGE = [
  "Usage: greyboxed <command> [options]",
  "",
  "Commands:",
  ...HELP_COMMANDS.map((cmd) => `  ${cmd.name.padEnd(10)} ${cmd.description}`),
  "",
  "Global options:",
  "  --json       Emit deterministic zero-ANSI JSON envelope",
  "  --ndjson     Stream newline-delimited CliEvent JSON objects",
  "  --human      Force React Ink interactive TUI output",
  "  --tty        Alias for --human",
  "  --dry-run    Print planned command execution without side effects",
  "  -h, --help   Show help (machine-readable when combined with --json)",
  "  -v, --version Show CLI version",
].join("\n");

export const CREATE_USAGE =
  "Usage: create-greyboxed <app-name> [--dir <path>] [--with-examples] [--yes] [--dry-run] [--json|--ndjson|--human]";

export const GLOBAL_OPTIONS = {
  json: { type: "boolean", default: false },
  ndjson: { type: "boolean", default: false },
  human: { type: "boolean", default: false },
  tty: { type: "boolean", default: false },
  help: { type: "boolean", short: "h", default: false },
  version: { type: "boolean", short: "v", default: false },
} as const;

const DRY_RUN_OPTIONS = {
  ...GLOBAL_OPTIONS,
  "dry-run": { type: "boolean", default: false },
} as const;

type OptionSpec = Record<
  string,
  { type: "boolean" | "string"; short?: string; default?: boolean | string }
>;

export interface UsageFailure {
  readonly ok: false;
  readonly exitCode: ExitCode;
  readonly message: string;
  readonly usage: string;
}

export const failUsage = (message: string, usage: string): UsageFailure => ({
  ok: false,
  exitCode: EXIT_USAGE,
  message,
  usage,
});

export function tryParse<T extends OptionSpec>(argv: readonly string[], options: T, usage: string) {
  try {
    return {
      ok: true as const,
      parsed: parseArgs({ args: [...argv], options, strict: true, allowPositionals: true }),
    };
  } catch (error) {
    return {
      ok: false as const,
      failure: failUsage(error instanceof Error ? error.message : String(error), usage),
    };
  }
}

export function parseDryRunFlags(argv: readonly string[]) {
  return tryParse(argv, DRY_RUN_OPTIONS, MAIN_USAGE);
}
