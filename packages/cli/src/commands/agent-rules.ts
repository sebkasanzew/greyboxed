import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const AGENT_RULES_BEGIN = "<!-- BEGIN:greyboxed-agent-rules -->";
export const AGENT_RULES_END = "<!-- END:greyboxed-agent-rules -->";

export const MANAGED_AGENT_RULES_BLOCK = [
  AGENT_RULES_BEGIN,
  "## greyboxed",
  "",
  "- Docs & glossary: `node_modules/@sebkas/greyboxed/docs/` (index: `llms.txt`).",
  "- Skills: `.agents/skills/` (sync updates with `greyboxed skills sync`).",
  "- Verify before finishing: `greyboxed check --json` or `gb check --json` (`--full` for all guardrails).",
  AGENT_RULES_END,
].join("\n");

async function shouldSyncAgentRules(cwd: string): Promise<boolean> {
  const configPath = path.join(cwd, "greyboxed.config.ts");
  if (!existsSync(configPath)) return true;
  try {
    const source = await readFile(configPath, "utf8");
    return !/\bagentRules\s*:\s*false\b/.test(source);
  } catch {
    return true;
  }
}

export function upsertAgentRulesBlock(existing: string): string {
  const beginIdx = existing.indexOf(AGENT_RULES_BEGIN);
  const endIdx = existing.indexOf(AGENT_RULES_END);
  if (beginIdx !== -1 && endIdx !== -1 && endIdx >= beginIdx) {
    const afterEnd = endIdx + AGENT_RULES_END.length;
    return `${existing.slice(0, beginIdx)}${MANAGED_AGENT_RULES_BLOCK}${existing.slice(afterEnd)}`;
  }
  const trimmed = existing.trimEnd();
  if (trimmed.length === 0) {
    return `${MANAGED_AGENT_RULES_BLOCK}\n`;
  }
  return `${trimmed}\n\n${MANAGED_AGENT_RULES_BLOCK}\n`;
}

export async function syncAgentRulesBlock(
  cwd: string,
): Promise<"updated" | "unchanged" | "disabled"> {
  if (!(await shouldSyncAgentRules(cwd))) {
    return "disabled";
  }
  const agentsPath = path.join(cwd, "AGENTS.md");
  const current = existsSync(agentsPath) ? await readFile(agentsPath, "utf8") : "";
  const next = upsertAgentRulesBlock(current);
  if (next === current) {
    return "unchanged";
  }
  await writeFile(agentsPath, next, "utf8");
  return "updated";
}
