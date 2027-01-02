import type { ParseResult } from "./parser.ts";
import { failUsage, GLOBAL_OPTIONS, MAIN_USAGE, tryParse } from "./parser-helpers.ts";

export type SkillsAction = "sync" | "list" | "status";

export const SKILLS_ACTIONS: readonly SkillsAction[] = ["sync", "list", "status"];

export interface SkillsInvocation {
  readonly kind: "skills";
  readonly action: SkillsAction;
  readonly cwd?: string;
  readonly source?: string;
  readonly dryRun: boolean;
  readonly force: boolean;
  readonly prune: boolean;
  readonly noClaudeSymlink: boolean;
}

const isSkillsAction = (value: string): value is SkillsAction =>
  SKILLS_ACTIONS.some((action) => action === value);

export function parseSkillsArgs(argv: readonly string[]): ParseResult {
  const result = tryParse(
    argv,
    {
      ...GLOBAL_OPTIONS,
      cwd: { type: "string" },
      source: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      force: { type: "boolean", default: false },
      prune: { type: "boolean", default: false },
      "no-claude-symlink": { type: "boolean", default: false },
    },
    MAIN_USAGE,
  );
  if (!result.ok) return result.failure;
  const { values, positionals } = result.parsed;
  if (values.help) return { ok: true, invocation: { kind: "help", commandName: "skills" } };
  const action = positionals[0];
  if (!action || !isSkillsAction(action)) {
    return failUsage(
      `Invalid or missing skills action. Expected one of: ${SKILLS_ACTIONS.join(", ")}.`,
      MAIN_USAGE,
    );
  }
  if (positionals.length > 1) {
    return failUsage(`Unexpected extra argument: ${positionals[1]}`, MAIN_USAGE);
  }
  return {
    ok: true,
    invocation: {
      kind: "skills",
      action,
      dryRun: values["dry-run"],
      force: values.force,
      prune: values.prune,
      noClaudeSymlink: values["no-claude-symlink"],
      ...(typeof values.cwd === "string" ? { cwd: values.cwd } : {}),
      ...(typeof values.source === "string" ? { source: values.source } : {}),
    },
  };
}
