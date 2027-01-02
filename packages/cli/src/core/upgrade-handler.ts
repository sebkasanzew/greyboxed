import path from "node:path";
import { findCodemodById, runUpgrade, UPGRADE_CODEMODS } from "../commands/upgrade.ts";
import type { UpgradeMigrationResult } from "../commands/upgrade-types.ts";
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
  if (status === "applied") return "ok";
  if (status === "applicable") return "ok";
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
  const doneBase = {
    type: "step:done" as const,
    id: migration.id,
    status: stepStatus,
    durationMs: 0,
    detail: migration.detail,
    timestampMs: Date.now(),
  };
  sink.emit(migration.remediation ? { ...doneBase, remediation: migration.remediation } : doneBase);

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

export async function handleUpgrade(
  sink: CliEventSink,
  invocation: Extract<CliInvocation, { kind: "upgrade" }>,
  ctx: HandlerContext,
  startedAt: number,
): Promise<ExitCode> {
  if (invocation.only !== undefined && !findCodemodById(invocation.only)) {
    const validIds = UPGRADE_CODEMODS.map((entry) => entry.id).join(", ");
    sink.emit({
      type: "diagnostic",
      severity: "error",
      code: "upgrade.unknown-codemod",
      message: `Unknown codemod id "${invocation.only}".`,
      remediation: `Use one of: ${validIds}`,
      timestampMs: Date.now(),
    });
    sink.emit({
      type: "summary",
      command: "upgrade",
      ok: false,
      exitCode: EXIT_USAGE,
      durationMs: Date.now() - startedAt,
      counts: { ok: 0, warn: 0, fail: 1, skip: 0 },
      data: { validIds: UPGRADE_CODEMODS.map((entry) => entry.id) },
      timestampMs: Date.now(),
    });
    return EXIT_USAGE;
  }

  const cwd = invocation.cwd ? path.resolve(ctx.cwd, invocation.cwd) : ctx.cwd;
  const report = await runUpgrade({
    cwd,
    apply: invocation.apply,
    allowDirty: invocation.allowDirty,
    ...(invocation.fromVersion !== undefined ? { fromVersion: invocation.fromVersion } : {}),
    ...(invocation.toVersion !== undefined ? { toVersion: invocation.toVersion } : {}),
    ...(invocation.only !== undefined ? { only: invocation.only } : {}),
  });

  const blocked = report.blockedReason === "dirty-worktree";
  const counts = { ok: 0, warn: 0, fail: 0, skip: 0 };
  for (const migration of report.migrations) {
    const status = emitMigrationEvents(sink, migration, blocked);
    counts[status] += 1;
  }

  if (blocked && report.remediation) {
    sink.emit({
      type: "diagnostic",
      severity: "error",
      code: "upgrade.dirty-worktree",
      message: "Refused to apply upgrades with uncommitted git changes.",
      remediation: report.remediation,
      timestampMs: Date.now(),
    });
    if (counts.fail === 0) counts.fail = 1;
  }

  const exitCode: ExitCode = report.ok ? EXIT_OK : EXIT_FAILURE;
  sink.emit({
    type: "summary",
    command: "upgrade",
    ok: report.ok,
    exitCode,
    durationMs: Date.now() - startedAt,
    counts,
    data: {
      cwd,
      dryRun: report.dryRun,
      fromVersion: report.fromVersion,
      toVersion: report.toVersion,
      targetPhysicsRuntimeVersion: report.targetPhysicsRuntimeVersion,
      gitDirty: report.gitDirty,
      ...(report.blockedReason ? { blockedReason: report.blockedReason } : {}),
      applied: report.appliedCount,
      skipped: report.skippedCount,
      manualRequired: report.manualRequiredCount,
      fileChanges: report.fileChanges.map((change) => ({
        path: change.path,
        kind: change.kind,
        codemodId: change.codemodId,
        additions: change.additions,
        deletions: change.deletions,
        hunkCount: change.hunkCount,
        diff: change.diff,
      })),
      migrations: report.migrations.map((m) => {
        const entry: Record<string, unknown> = {
          id: m.id,
          status: m.status,
          severity: m.severity,
          automated: m.automated,
          fromRange: m.fromRange,
          toVersion: m.toVersion,
          detail: m.detail,
          findings: m.findings,
        };
        if (m.remediation) entry["remediation"] = m.remediation;
        return entry;
      }),
    },
    timestampMs: Date.now(),
  });
  return exitCode;
}
