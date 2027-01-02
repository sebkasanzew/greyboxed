import path from "node:path";
import { syncSkills } from "../commands/skills-sync.ts";
import { findCodemodById, runUpgrade, UPGRADE_CODEMODS } from "../commands/upgrade.ts";
import type { UpgradeMigrationResult, UpgradeReport } from "../commands/upgrade-types.ts";
import {
  type CliEventSink,
  EXIT_FAILURE,
  EXIT_OK,
  EXIT_USAGE,
  type ExitCode,
  type StepStatus,
} from "./events.ts";
import type { HandlerContext } from "./handlers.ts";
import type { CliInvocation } from "./parser.ts";

function statusToStepStatus(
  status: UpgradeMigrationResult["status"],
  blocked: boolean,
): StepStatus {
  if (status === "applied" || status === "applicable") return "ok";
  if (status === "manual-required") return "warn";
  return blocked ? "fail" : "skip";
}

function emitMigrationEvents(
  sink: CliEventSink,
  migration: UpgradeMigrationResult,
  blocked: boolean,
): StepStatus {
  sink.emit({
    type: "step:start",
    id: migration.id,
    label: migration.id,
    detail: `${migration.fromRange} -> ${migration.toVersion} (${migration.severity})`,
    timestampMs: Date.now(),
  });
  const stepStatus = statusToStepStatus(migration.status, blocked);
  sink.emit({
    type: "step:done",
    id: migration.id,
    status: stepStatus,
    durationMs: 0,
    detail: migration.detail,
    timestampMs: Date.now(),
    ...(migration.remediation ? { remediation: migration.remediation } : {}),
  });
  for (const finding of migration.findings) {
    sink.emit({
      type: "diagnostic",
      severity: "warn",
      code: `upgrade.${migration.id}`,
      message: finding.message,
      path: finding.path,
      remediation: finding.remediation,
      timestampMs: Date.now(),
    });
  }
  for (const edit of migration.edits) {
    sink.emit({
      type: "diagnostic",
      severity: "info",
      code: "upgrade.diff",
      message: edit.diff,
      path: edit.path,
      timestampMs: Date.now(),
    });
  }
  return stepStatus;
}

function serializeUpgradeData(
  cwd: string,
  report: UpgradeReport,
  skillsSync: Awaited<ReturnType<typeof syncSkills>> | undefined,
): Record<string, unknown> {
  return {
    cwd,
    dryRun: report.dryRun,
    ...(skillsSync ? { skillsSync } : {}),
    fromVersion: report.fromVersion,
    toVersion: report.toVersion,
    targetPhysicsRuntimeVersion: report.targetPhysicsRuntimeVersion,
    gitDirty: report.gitDirty,
    ...(report.blockedReason ? { blockedReason: report.blockedReason } : {}),
    applied: report.appliedCount,
    skipped: report.skippedCount,
    manualRequired: report.manualRequiredCount,
    fileChanges: report.fileChanges.map((c) => ({
      path: c.path,
      kind: c.kind,
      codemodId: c.codemodId,
      additions: c.additions,
      deletions: c.deletions,
      hunkCount: c.hunkCount,
      diff: c.diff,
    })),
    migrations: report.migrations.map((m) => ({
      id: m.id,
      status: m.status,
      severity: m.severity,
      automated: m.automated,
      fromRange: m.fromRange,
      toVersion: m.toVersion,
      detail: m.detail,
      findings: m.findings,
      ...(m.remediation ? { remediation: m.remediation } : {}),
    })),
  };
}

function emitUnknownCodemod(sink: CliEventSink, only: string, startedAt: number): ExitCode {
  const validIds = UPGRADE_CODEMODS.map((entry) => entry.id);
  sink.emit({
    type: "diagnostic",
    severity: "error",
    code: "upgrade.unknown-codemod",
    message: `Unknown codemod id "${only}".`,
    remediation: `Use one of: ${validIds.join(", ")}`,
    timestampMs: Date.now(),
  });
  sink.emit({
    type: "summary",
    command: "upgrade",
    ok: false,
    exitCode: EXIT_USAGE,
    durationMs: Date.now() - startedAt,
    counts: { ok: 0, warn: 0, fail: 1, skip: 0 },
    data: { validIds },
    timestampMs: Date.now(),
  });
  return EXIT_USAGE;
}

function buildUpgradeInput(cwd: string, invocation: Extract<CliInvocation, { kind: "upgrade" }>) {
  return {
    cwd,
    apply: invocation.apply,
    allowDirty: invocation.allowDirty,
    ...(invocation.fromVersion !== undefined ? { fromVersion: invocation.fromVersion } : {}),
    ...(invocation.toVersion !== undefined ? { toVersion: invocation.toVersion } : {}),
    ...(invocation.only !== undefined ? { only: invocation.only } : {}),
  };
}

function recordBlockedDirty(
  sink: CliEventSink,
  counts: { ok: number; warn: number; fail: number; skip: number },
  remediation: string,
): void {
  sink.emit({
    type: "diagnostic",
    severity: "error",
    code: "upgrade.dirty-worktree",
    message: "Refused to apply upgrades with uncommitted git changes.",
    remediation,
    timestampMs: Date.now(),
  });
  if (counts.fail === 0) counts.fail = 1;
}

export async function handleUpgrade(
  sink: CliEventSink,
  invocation: Extract<CliInvocation, { kind: "upgrade" }>,
  ctx: HandlerContext,
  startedAt: number,
): Promise<ExitCode> {
  if (invocation.only !== undefined && !findCodemodById(invocation.only)) {
    return emitUnknownCodemod(sink, invocation.only, startedAt);
  }
  const cwd = invocation.cwd ? path.resolve(ctx.cwd, invocation.cwd) : ctx.cwd;
  const report = await runUpgrade(buildUpgradeInput(cwd, invocation));
  const blocked = report.blockedReason === "dirty-worktree";
  const counts = { ok: 0, warn: 0, fail: 0, skip: 0 };
  for (const migration of report.migrations) {
    counts[emitMigrationEvents(sink, migration, blocked)] += 1;
  }
  if (blocked && report.remediation) {
    recordBlockedDirty(sink, counts, report.remediation);
  }
  const skillsSync =
    invocation.syncSkills && report.ok && invocation.apply
      ? await syncSkills({ cwd, dryRun: false, force: false, prune: false, noClaudeSymlink: false })
      : undefined;
  const ok = report.ok && (skillsSync?.ok ?? true);
  const exitCode: ExitCode = ok ? EXIT_OK : EXIT_FAILURE;
  sink.emit({
    type: "summary",
    command: "upgrade",
    ok,
    exitCode,
    durationMs: Date.now() - startedAt,
    counts,
    data: serializeUpgradeData(cwd, report, skillsSync),
    timestampMs: Date.now(),
  });
  return exitCode;
}
