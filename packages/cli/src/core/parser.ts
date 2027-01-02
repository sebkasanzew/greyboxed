import { isPackageManager, type PackageManager } from "../commands/package-manager.ts";
import type { ExitCode } from "./events.ts";
import {
  ASSET_ACTIONS,
  type AssetAction,
  type CheckProfile,
  CLI_VERSION,
  CREATE_USAGE,
  failUsage,
  GLOBAL_OPTIONS,
  HELP_COMMANDS,
  LEVEL_ACTIONS,
  type LevelAction,
  MAIN_USAGE,
  parseDryRunFlags,
  parseUpgradeArgs,
  tryParse,
  type UpgradeInvocation,
} from "./parser-helpers.ts";
import {
  parseSkillsArgs,
  SKILLS_ACTIONS,
  type SkillsAction,
  type SkillsInvocation,
} from "./parser-skills.ts";

export {
  ASSET_ACTIONS,
  type AssetAction,
  type CheckProfile,
  CLI_VERSION,
  CREATE_USAGE,
  HELP_COMMANDS,
  LEVEL_ACTIONS,
  type LevelAction,
  MAIN_USAGE,
  SKILLS_ACTIONS,
  type SkillsAction,
  type SkillsInvocation,
  type UpgradeInvocation,
};

const PACKAGE_NAME_RE =
  /^(?:@[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?\/)?[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/;

export type CliInvocation =
  | { readonly kind: "help"; readonly commandName: string }
  | { readonly kind: "version" }
  | { readonly kind: "dev"; readonly dryRun: boolean }
  | { readonly kind: "build"; readonly dryRun: boolean }
  | { readonly kind: "check"; readonly profile: CheckProfile; readonly dryRun: boolean }
  | { readonly kind: "assets"; readonly action: AssetAction; readonly dryRun: boolean }
  | { readonly kind: "levels"; readonly action: LevelAction; readonly dryRun: boolean }
  | { readonly kind: "doctor"; readonly cwd?: string }
  | SkillsInvocation
  | UpgradeInvocation
  | {
      readonly kind: "create";
      readonly appName: string;
      readonly pm?: PackageManager;
      readonly dir?: string;
      readonly withExamples: boolean;
      readonly yes: boolean;
      readonly dryRun: boolean;
    };

export type ParseResult =
  | { readonly ok: true; readonly invocation: CliInvocation }
  | {
      readonly ok: false;
      readonly exitCode: ExitCode;
      readonly message: string;
      readonly usage: string;
    };

const isAssetAction = (v: string): v is AssetAction => ASSET_ACTIONS.some((i) => i === v);
const isLevelAction = (v: string): v is LevelAction => LEVEL_ACTIONS.some((i) => i === v);

export function parseCreateArgs(argv: readonly string[]): ParseResult {
  const result = tryParse(
    argv,
    {
      ...GLOBAL_OPTIONS,
      pm: { type: "string" },
      dir: { type: "string" },
      "with-examples": { type: "boolean", default: false },
      yes: { type: "boolean", short: "y", default: false },
      "dry-run": { type: "boolean", default: false },
    },
    CREATE_USAGE,
  );
  if (!result.ok) return result.failure;
  const { values, positionals } = result.parsed;
  if (values.help) return { ok: true, invocation: { kind: "help", commandName: "create" } };
  if (values.version) return { ok: true, invocation: { kind: "version" } };
  const appName = positionals[0];
  if (!appName) return failUsage("Missing required <app-name> argument.", CREATE_USAGE);
  if (positionals.length > 1) {
    return failUsage(`Unexpected extra argument: ${positionals[1]}`, CREATE_USAGE);
  }
  if (!PACKAGE_NAME_RE.test(appName)) {
    return failUsage(`Invalid app name "${appName}". Use lowercase slug characters.`, CREATE_USAGE);
  }
  if (typeof values.pm === "string" && !isPackageManager(values.pm)) {
    return failUsage(
      `Invalid package manager "${values.pm}". Expected pnpm, npm, or bun.`,
      CREATE_USAGE,
    );
  }
  const base = {
    kind: "create" as const,
    appName,
    withExamples: values["with-examples"],
    yes: values.yes,
    dryRun: values["dry-run"],
    ...(typeof values.pm === "string" && isPackageManager(values.pm) ? { pm: values.pm } : {}),
    ...(typeof values.dir === "string" ? { dir: values.dir } : {}),
  };
  return { ok: true, invocation: base };
}

function parseCheckArgs(argv: readonly string[]): ParseResult {
  const result = tryParse(
    argv,
    {
      ...GLOBAL_OPTIONS,
      fast: { type: "boolean", default: false },
      full: { type: "boolean", default: false },
      deep: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
    },
    MAIN_USAGE,
  );
  if (!result.ok) return result.failure;
  const { values, positionals } = result.parsed;
  if (values.help) return { ok: true, invocation: { kind: "help", commandName: "check" } };
  if (positionals.length > 0) {
    return failUsage(`Unexpected argument for check: ${positionals[0]}`, MAIN_USAGE);
  }
  const selected = [
    values.fast ? "fast" : null,
    values.full ? "full" : null,
    values.deep ? "deep" : null,
  ].filter((item): item is CheckProfile => item !== null);
  if (selected.length > 1) {
    return failUsage("Pass only one of --fast, --full, or --deep.", MAIN_USAGE);
  }
  return {
    ok: true,
    invocation: { kind: "check", profile: selected[0] ?? "fast", dryRun: values["dry-run"] },
  };
}

function unwrapDryRun(command: "dev" | "build" | "assets" | "levels", argv: readonly string[]) {
  const result = parseDryRunFlags(argv);
  if (!result.ok) return { ok: false as const, failure: result.failure };
  const { values, positionals } = result.parsed;
  if (values.help) {
    return {
      ok: false as const,
      failure: { ok: true as const, invocation: { kind: "help" as const, commandName: command } },
    };
  }
  return { ok: true as const, dryRun: values["dry-run"], positionals };
}

function parseSimpleDryRun(command: "dev" | "build", argv: readonly string[]): ParseResult {
  const res = unwrapDryRun(command, argv);
  if (!res.ok) return res.failure;
  if (res.positionals.length > 0) {
    return failUsage(`Unexpected argument for ${command}: ${res.positionals[0]}`, MAIN_USAGE);
  }
  return { ok: true, invocation: { kind: command, dryRun: res.dryRun } };
}

function parseAction(
  command: "assets" | "levels",
  argv: readonly string[],
  allowed: readonly string[],
  makeInvocation: (action: string, dryRun: boolean) => CliInvocation | null,
): ParseResult {
  const res = unwrapDryRun(command, argv);
  if (!res.ok) return res.failure;
  const action = res.positionals[0];
  const invocation = action ? makeInvocation(action, res.dryRun) : null;
  if (!invocation) {
    return failUsage(
      `Invalid or missing ${command} action. Expected one of: ${allowed.join(", ")}.`,
      MAIN_USAGE,
    );
  }
  if (res.positionals.length > 1) {
    return failUsage(`Unexpected extra argument: ${res.positionals[1]}`, MAIN_USAGE);
  }
  return { ok: true, invocation };
}

function parseDoctorArgs(argv: readonly string[]): ParseResult {
  const result = tryParse(argv, { ...GLOBAL_OPTIONS, cwd: { type: "string" } }, MAIN_USAGE);
  if (!result.ok) return result.failure;
  const { values, positionals } = result.parsed;
  if (values.help) return { ok: true, invocation: { kind: "help", commandName: "doctor" } };
  if (positionals.length > 0) {
    return failUsage(`Unexpected argument for doctor: ${positionals[0]}`, MAIN_USAGE);
  }
  return {
    ok: true,
    invocation:
      typeof values.cwd === "string" ? { kind: "doctor", cwd: values.cwd } : { kind: "doctor" },
  };
}

const SUBCOMMAND_PARSERS: Record<string, (argv: readonly string[]) => ParseResult> = {
  dev: (rest) => parseSimpleDryRun("dev", rest),
  build: (rest) => parseSimpleDryRun("build", rest),
  check: parseCheckArgs,
  assets: (rest) =>
    parseAction("assets", rest, ASSET_ACTIONS, (action, dryRun) =>
      isAssetAction(action) ? { kind: "assets", action, dryRun } : null,
    ),
  levels: (rest) =>
    parseAction("levels", rest, LEVEL_ACTIONS, (action, dryRun) =>
      isLevelAction(action) ? { kind: "levels", action, dryRun } : null,
    ),
  doctor: parseDoctorArgs,
  skills: parseSkillsArgs,
  upgrade: parseUpgradeArgs,
  create: parseCreateArgs,
};

export function parseCliArgs(argv: readonly string[]): ParseResult {
  const first = argv[0];
  if (first === undefined || first === "-h" || first === "--help") {
    return { ok: true, invocation: { kind: "help", commandName: "greyboxed" } };
  }
  if (first === "-v" || first === "--version") return { ok: true, invocation: { kind: "version" } };
  if (first.startsWith("-")) {
    const res = tryParse(argv, GLOBAL_OPTIONS, MAIN_USAGE);
    if (!res.ok) return res.failure;
    if (res.parsed.values.help) {
      return { ok: true, invocation: { kind: "help", commandName: "greyboxed" } };
    }
    if (res.parsed.values.version) return { ok: true, invocation: { kind: "version" } };
    return failUsage("Missing command.", MAIN_USAGE);
  }
  const parser = SUBCOMMAND_PARSERS[first];
  return parser ? parser(argv.slice(1)) : failUsage(`Unknown command "${first}".`, MAIN_USAGE);
}
