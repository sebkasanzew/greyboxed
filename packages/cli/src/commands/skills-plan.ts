import { existsSync } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { canonicalPath, type ManagedSkillEntry, type SkillSnapshot } from "./skills-manifest.ts";

export type SkillSyncStatus =
  "added" | "updated" | "up-to-date" | "custom-preserved" | "orphaned" | "pruned" | "conflict";

export interface SkillSyncItem {
  readonly name: string;
  readonly status: SkillSyncStatus;
  readonly detail: string;
  readonly remediation?: string;
}

export interface PlanDecision {
  readonly item: SkillSyncItem;
  readonly action: "none" | "copy" | "delete";
  readonly manifestEntry?: ManagedSkillEntry;
}

export interface SourceResolution {
  readonly ok: true;
  readonly sourceDir: string;
  readonly sourceIsSelf: boolean;
}

export interface SourceFailure {
  readonly ok: false;
  readonly error: string;
}

async function isDirectory(dirPath: string): Promise<boolean> {
  if (!existsSync(dirPath)) return false;
  try {
    return (await stat(dirPath)).isDirectory();
  } catch {
    return false;
  }
}

export async function resolveSkillsSource(
  cwd: string,
  targetDir: string,
  explicitSource?: string,
): Promise<SourceResolution | SourceFailure> {
  if (explicitSource !== undefined) {
    const resolved = path.resolve(cwd, explicitSource);
    if (!(await isDirectory(resolved))) {
      return { ok: false, error: `Skills source directory not found: ${resolved}` };
    }
    const self = (await canonicalPath(resolved)) === (await canonicalPath(targetDir));
    return { ok: true, sourceDir: resolved, sourceIsSelf: self };
  }
  const candidates = [
    path.join(cwd, "node_modules/@sebkas/greyboxed/skills"),
    path.join(cwd, "node_modules/@greyboxed/cli/skills"),
    targetDir,
  ];
  const checks = await Promise.all(
    candidates.map(async (candidate) => ({ candidate, exists: await isDirectory(candidate) })),
  );
  const match = checks.find((entry) => entry.exists);
  if (match) {
    const [resolvedCandidate, resolvedTarget] = await Promise.all([
      canonicalPath(match.candidate),
      canonicalPath(targetDir),
    ]);
    return {
      ok: true,
      sourceDir: match.candidate,
      sourceIsSelf: resolvedCandidate === resolvedTarget,
    };
  }
  return { ok: false, error: "No upstream greyboxed skills directory found." };
}

function planOrphanedSkill(
  name: string,
  local: SkillSnapshot | undefined,
  managed: ManagedSkillEntry,
  flags: { readonly force: boolean; readonly prune: boolean },
): PlanDecision {
  if (!local) {
    return flags.prune
      ? { item: { name, status: "pruned", detail: "Removed stale manifest entry" }, action: "none" }
      : {
          item: {
            name,
            status: "orphaned",
            detail: "Removed upstream and missing locally",
            remediation: "Re-run with --prune to remove stale manifest entry.",
          },
          action: "none",
          manifestEntry: managed,
        };
  }
  const localModified = local.sha256 !== managed.sha256;
  if (localModified && !flags.force) {
    return {
      item: {
        name,
        status: "conflict",
        detail: "Orphaned skill has local edits",
        remediation: `Re-run \`greyboxed skills sync --prune --force\` to delete ${name}.`,
      },
      action: "none",
      manifestEntry: managed,
    };
  }
  return flags.prune
    ? {
        item: { name, status: "pruned", detail: "Removed orphaned upstream skill" },
        action: "delete",
      }
    : {
        item: {
          name,
          status: "orphaned",
          detail: "Removed upstream (retained locally)",
          remediation: "Re-run with --prune to remove unmodified orphaned skill.",
        },
        action: "none",
        manifestEntry: managed,
      };
}

export function planSkill(
  name: string,
  upstream: SkillSnapshot | undefined,
  local: SkillSnapshot | undefined,
  managed: ManagedSkillEntry | undefined,
  flags: { readonly force: boolean; readonly prune: boolean; readonly timestamp: string },
): PlanDecision {
  if (!managed) {
    if (local) {
      return {
        item: {
          name,
          status: "custom-preserved",
          detail: "Project-custom skill preserved untouched",
        },
        action: "none",
      };
    }
    return {
      item: { name, status: "added", detail: "New upstream skill" },
      action: "copy",
      manifestEntry: {
        sha256: upstream?.sha256 ?? "",
        files: upstream?.files ?? {},
        syncedAt: flags.timestamp,
      },
    };
  }

  if (!upstream) {
    return planOrphanedSkill(name, local, managed, flags);
  }

  const localModified = !local || local.sha256 !== managed.sha256;
  const upstreamChanged = upstream.sha256 !== managed.sha256;
  if (!localModified) {
    return upstreamChanged
      ? {
          item: { name, status: "updated", detail: "Updated unmodified managed skill" },
          action: "copy",
          manifestEntry: {
            sha256: upstream.sha256,
            files: upstream.files,
            syncedAt: flags.timestamp,
          },
        }
      : {
          item: { name, status: "up-to-date", detail: "Matches upstream" },
          action: "none",
          manifestEntry: managed,
        };
  }
  if (!flags.force) {
    return {
      item: {
        name,
        status: "conflict",
        detail: local ? "Managed skill has local edits" : "Managed skill was deleted locally",
        remediation: `Re-run \`greyboxed skills sync --force\` to overwrite ${name} with upstream.`,
      },
      action: "none",
      manifestEntry: managed,
    };
  }
  return {
    item: { name, status: "updated", detail: "Overwrote local edits with --force" },
    action: "copy",
    manifestEntry: { sha256: upstream.sha256, files: upstream.files, syncedAt: flags.timestamp },
  };
}
