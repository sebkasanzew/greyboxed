import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createUnifiedDiff } from "./upgrade-diff.ts";
import {
  detectGitDirty,
  listWorkspaceFiles,
  matchesUpgradeWindow,
  parseSemver,
} from "./upgrade-fs.ts";
import { findCodemodById, UPGRADE_CODEMODS } from "./upgrade-registry.ts";
import type {
  CodemodDefinition,
  CodemodFileEdit,
  CodemodScanContext,
  MigrationStatus,
  UpgradeInput,
  UpgradeMigrationResult,
  UpgradeReport,
} from "./upgrade-types.ts";

export { detectGitDirty, findCodemodById, parseSemver, UPGRADE_CODEMODS };

export const DEFAULT_FROM_VERSION = "0.0.0";
export const DEFAULT_TO_VERSION = "0.2.0";
export const DEFAULT_PHYSICS_RUNTIME_VERSION = "0.21.0";

function resolveCodemods(
  fromVersion: string,
  toVersion: string,
  only: string | undefined,
): readonly CodemodDefinition[] {
  if (only !== undefined) {
    const match = findCodemodById(only);
    return match ? [match] : [];
  }
  return UPGRADE_CODEMODS.filter((entry) => matchesUpgradeWindow(entry, fromVersion, toVersion));
}

function summarizeMigration(
  codemod: CodemodDefinition,
  edits: readonly CodemodFileEdit[],
  findingsCount: number,
  dryRun: boolean,
  blocked: boolean,
): { readonly status: MigrationStatus; readonly detail: string; readonly remediation?: string } {
  if (codemod.automated) {
    if (edits.length === 0) return { status: "skipped", detail: "Already up to date (0 files)" };
    if (blocked) {
      return {
        status: "skipped",
        detail: `${edits.length} file(s) pending (dirty git working tree)`,
        remediation: "Commit or stash local changes, or re-run with --allow-dirty.",
      };
    }
    return dryRun
      ? { status: "applicable", detail: `${edits.length} file(s) would change (preview)` }
      : { status: "applied", detail: `Updated ${edits.length} file(s)` };
  }
  if (findingsCount === 0) return { status: "skipped", detail: "No advisory issues found" };
  return {
    status: "manual-required",
    detail: `${findingsCount} replay file(s) require manual regeneration`,
    remediation: "Regenerate flagged *.replay.json files against the target physics runtime.",
  };
}

async function evaluateCodemod(
  codemod: CodemodDefinition,
  ctx: CodemodScanContext,
  virtualFiles: Map<string, string>,
  dryRun: boolean,
  blocked: boolean,
): Promise<UpgradeMigrationResult> {
  const evalResult = await codemod.run(ctx);
  const edits: CodemodFileEdit[] = [];
  for (const rawEdit of evalResult.edits) {
    const diff = createUnifiedDiff(rawEdit.path, rawEdit.before, rawEdit.after);
    if (!diff.hasChanges) continue;
    edits.push({
      ...rawEdit,
      codemodId: codemod.id,
      diff: diff.diff,
      additions: diff.additions,
      deletions: diff.deletions,
      hunkCount: diff.hunkCount,
    });
    if (codemod.automated && !blocked) virtualFiles.set(rawEdit.path, rawEdit.after);
  }
  const summary = summarizeMigration(codemod, edits, evalResult.findings.length, dryRun, blocked);
  const base: UpgradeMigrationResult = {
    id: codemod.id,
    title: codemod.title,
    description: codemod.description,
    fromRange: codemod.fromRange,
    toVersion: codemod.toVersion,
    severity: codemod.severity,
    automated: codemod.automated,
    status: summary.status,
    edits,
    findings: evalResult.findings,
    detail: summary.detail,
  };
  return summary.remediation ? { ...base, remediation: summary.remediation } : base;
}

async function writeFinalEdits(cwd: string, changes: readonly CodemodFileEdit[]): Promise<void> {
  const finalEdits = new Map<string, string>();
  for (const change of changes) finalEdits.set(change.path, change.after);
  await Promise.all(
    [...finalEdits.entries()].map(async ([relPath, content]) => {
      const abs = path.join(cwd, relPath);
      await mkdir(path.dirname(abs), { recursive: true });
      await writeFile(abs, content, "utf8");
    }),
  );
}

export async function runUpgrade(input: UpgradeInput): Promise<UpgradeReport> {
  const fromVersion = input.fromVersion ?? DEFAULT_FROM_VERSION;
  const toVersion = input.toVersion ?? DEFAULT_TO_VERSION;
  const targetPhysicsRuntimeVersion =
    input.targetPhysicsRuntimeVersion ?? DEFAULT_PHYSICS_RUNTIME_VERSION;
  const dryRun = !input.apply;
  const dirtyChecker = input.isDirty ?? detectGitDirty;
  const gitDirty = input.apply && !input.allowDirty ? await dirtyChecker(input.cwd) : false;
  const blocked = input.apply && !input.allowDirty && gitDirty;

  const files = await listWorkspaceFiles(input.cwd);
  const virtualFiles = new Map<string, string>();
  const ctx: CodemodScanContext = {
    cwd: input.cwd,
    fromVersion,
    toVersion,
    targetPhysicsRuntimeVersion,
    files,
    readFile: async (relPath) => {
      const cached = virtualFiles.get(relPath);
      if (cached !== undefined) return cached;
      const text = await readFile(path.join(input.cwd, relPath), "utf8");
      virtualFiles.set(relPath, text);
      return text;
    },
  };

  const selected = resolveCodemods(fromVersion, toVersion, input.only);
  const migrations = await selected.reduce<Promise<UpgradeMigrationResult[]>>(
    async (accPromise, codemod) => {
      const acc = await accPromise;
      acc.push(await evaluateCodemod(codemod, ctx, virtualFiles, dryRun, blocked));
      return acc;
    },
    Promise.resolve([]),
  );

  const fileChanges = migrations.flatMap((m) => m.edits);
  if (input.apply && !blocked) await writeFinalEdits(input.cwd, fileChanges);

  const baseReport: UpgradeReport = {
    ok: !blocked,
    dryRun,
    fromVersion,
    toVersion,
    targetPhysicsRuntimeVersion,
    gitDirty,
    appliedCount: migrations.reduce((n, m) => n + (m.status === "applied" ? m.edits.length : 0), 0),
    skippedCount: migrations.filter((m) => m.status === "skipped").length,
    manualRequiredCount: migrations.reduce(
      (n, m) => n + (m.status === "manual-required" ? m.findings.length : 0),
      0,
    ),
    fileChanges,
    migrations,
  };
  return blocked
    ? {
        ...baseReport,
        blockedReason: "dirty-worktree",
        remediation:
          "Working tree has uncommitted changes. Commit/stash changes or pass --allow-dirty.",
      }
    : baseReport;
}
