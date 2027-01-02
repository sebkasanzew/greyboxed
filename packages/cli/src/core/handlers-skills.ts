import path from "node:path";
import {
  getSkillsStatus,
  listSkills,
  type SkillSyncStatus,
  syncSkills,
} from "../commands/skills-sync.ts";
import {
  type CliEventSink,
  EXIT_FAILURE,
  EXIT_OK,
  type ExitCode,
  type StepStatus,
  type SummaryCounts,
} from "./events.ts";
import type { HandlerContext } from "./handlers.ts";
import type { SkillsInvocation } from "./parser-skills.ts";

function syncStatusToStepStatus(status: SkillSyncStatus, mode: "sync" | "status"): StepStatus {
  if (status === "conflict") return "fail";
  if (status === "orphaned") return "warn";
  if (status === "custom-preserved") return mode === "status" ? "ok" : "skip";
  if (mode === "status" && (status === "added" || status === "updated")) return "warn";
  return "ok";
}

function addCount(
  counts: { ok: number; warn: number; fail: number; skip: number },
  status: keyof SummaryCounts,
): void {
  counts[status] += 1;
}

async function handleSkillsList(
  sink: CliEventSink,
  cwd: string,
  startedAt: number,
): Promise<ExitCode> {
  const report = await listSkills(cwd);
  const counts = { ok: 0, warn: 0, fail: 0, skip: 0 };
  if (report.skills.length === 0) {
    sink.emit({
      type: "step:start",
      id: "skills.list",
      label: "Installed skills",
      timestampMs: Date.now(),
    });
    sink.emit({
      type: "step:done",
      id: "skills.list",
      status: "skip",
      durationMs: Date.now() - startedAt,
      detail: `No skills found in ${report.targetDir}`,
      timestampMs: Date.now(),
    });
    addCount(counts, "skip");
  } else {
    for (const skill of report.skills) {
      const status: StepStatus = skill.kind === "modified" ? "warn" : "ok";
      sink.emit({
        type: "step:start",
        id: `skills.${skill.name}`,
        label: skill.name,
        timestampMs: Date.now(),
      });
      sink.emit({
        type: "step:done",
        id: `skills.${skill.name}`,
        status,
        durationMs: 0,
        detail: `${skill.kind} (${skill.fileCount} files)`,
        timestampMs: Date.now(),
      });
      addCount(counts, status);
    }
  }
  sink.emit({
    type: "summary",
    command: "skills",
    ok: true,
    exitCode: EXIT_OK,
    durationMs: Date.now() - startedAt,
    counts,
    data: { action: "list", ...report },
    timestampMs: Date.now(),
  });
  return EXIT_OK;
}

export async function handleSkills(
  sink: CliEventSink,
  invocation: SkillsInvocation,
  ctx: HandlerContext,
  startedAt: number,
): Promise<ExitCode> {
  const cwd = invocation.cwd ? path.resolve(ctx.cwd, invocation.cwd) : ctx.cwd;
  if (invocation.action === "list") {
    return handleSkillsList(sink, cwd, startedAt);
  }

  const shared = {
    cwd,
    noClaudeSymlink: invocation.noClaudeSymlink,
    ...(invocation.source !== undefined ? { source: invocation.source } : {}),
  };
  const report =
    invocation.action === "status"
      ? await getSkillsStatus(shared)
      : await syncSkills({
          ...shared,
          dryRun: invocation.dryRun,
          force: invocation.force,
          prune: invocation.prune,
        });

  const counts = { ok: 0, warn: 0, fail: 0, skip: 0 };
  if (report.error) {
    sink.emit({
      type: "diagnostic",
      severity: "error",
      code: "skills.source-missing",
      message: report.error,
      remediation: "Pass --source <dir> or install @sebkas/greyboxed in node_modules.",
      timestampMs: Date.now(),
    });
    addCount(counts, "fail");
  }

  for (const skill of report.skills) {
    const stepStatus = syncStatusToStepStatus(skill.status, invocation.action);
    sink.emit({
      type: "step:start",
      id: `skills.${skill.name}`,
      label: skill.name,
      timestampMs: Date.now(),
    });
    sink.emit({
      type: "step:done",
      id: `skills.${skill.name}`,
      status: stepStatus,
      durationMs: 0,
      detail: `${skill.status}: ${skill.detail}`,
      timestampMs: Date.now(),
      ...(skill.remediation ? { remediation: skill.remediation } : {}),
    });
    addCount(counts, stepStatus);
  }

  if (report.claudeSymlink.status === "preserved" || report.claudeSymlink.status === "missing") {
    sink.emit({
      type: "diagnostic",
      severity: "warn",
      code: `skills.claude-symlink.${report.claudeSymlink.status}`,
      message: report.claudeSymlink.message,
      path: report.claudeSymlink.path,
      timestampMs: Date.now(),
    });
  } else if (report.claudeSymlink.status === "created") {
    sink.emit({
      type: "diagnostic",
      severity: "info",
      code: "skills.claude-symlink.created",
      message: report.claudeSymlink.message,
      path: report.claudeSymlink.path,
      timestampMs: Date.now(),
    });
  }

  const exitCode: ExitCode = report.ok ? EXIT_OK : EXIT_FAILURE;
  sink.emit({
    type: "summary",
    command: "skills",
    ok: report.ok,
    exitCode,
    durationMs: Date.now() - startedAt,
    counts,
    data: { action: invocation.action, ...report },
    timestampMs: Date.now(),
  });
  return exitCode;
}
