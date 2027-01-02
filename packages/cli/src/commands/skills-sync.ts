import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { CLI_VERSION } from "../core/parser-helpers.ts";
import {
  compareText,
  type ManagedSkillEntry,
  readSkillsManifest,
  resolveFrameworkVersion,
  SKILLS_MANIFEST_FILENAME,
  type SkillSnapshot,
  scanSkillsRoot,
  writeSkillsManifest,
} from "./skills-manifest.ts";
import {
  type PlanDecision,
  planSkill,
  resolveSkillsSource,
  type SkillSyncItem,
  type SkillSyncStatus,
} from "./skills-plan.ts";
import { type ClaudeSymlinkResult, reconcileClaudeSymlink } from "./skills-symlink.ts";

export type { ClaudeSymlinkResult, SkillSyncItem, SkillSyncStatus };
export { SKILLS_MANIFEST_FILENAME };

export type SkillListKind = "managed" | "modified" | "custom";

export interface SkillsSyncInput {
  readonly cwd: string;
  readonly source?: string;
  readonly dryRun: boolean;
  readonly force: boolean;
  readonly prune: boolean;
  readonly noClaudeSymlink: boolean;
  readonly now?: () => string;
}

export interface SkillsSyncReport {
  readonly ok: boolean;
  readonly cwd: string;
  readonly sourceDir: string | null;
  readonly targetDir: string;
  readonly sourceIsSelf: boolean;
  readonly dryRun: boolean;
  readonly frameworkVersion: string;
  readonly claudeSymlink: ClaudeSymlinkResult;
  readonly skills: readonly SkillSyncItem[];
  readonly error?: string;
}

export interface SkillsListItem {
  readonly name: string;
  readonly kind: SkillListKind;
  readonly sha256: string;
  readonly fileCount: number;
  readonly syncedAt?: string;
}

export interface SkillsListReport {
  readonly cwd: string;
  readonly targetDir: string;
  readonly frameworkVersion: string | null;
  readonly skills: readonly SkillsListItem[];
}

async function applyPlan(
  sourceDir: string,
  targetDir: string,
  decisions: readonly PlanDecision[],
): Promise<void> {
  await mkdir(targetDir, { recursive: true });
  await Promise.all(
    decisions.map(async (decision) => {
      const dest = path.join(targetDir, decision.item.name);
      if (decision.action === "copy") {
        await rm(dest, { recursive: true, force: true });
        await cp(path.join(sourceDir, decision.item.name), dest, { recursive: true });
      } else if (decision.action === "delete") {
        await rm(dest, { recursive: true, force: true });
      }
    }),
  );
}

async function persistDecisions(
  sourceDir: string,
  targetDir: string,
  decisions: readonly PlanDecision[],
  previous: Awaited<ReturnType<typeof readSkillsManifest>>,
  frameworkVersion: string,
): Promise<void> {
  await applyPlan(sourceDir, targetDir, decisions);
  const nextManaged: Record<string, ManagedSkillEntry> = {};
  for (const decision of decisions) {
    if (decision.manifestEntry) nextManaged[decision.item.name] = decision.manifestEntry;
  }
  const mutated =
    previous === null ||
    previous.frameworkVersion !== frameworkVersion ||
    decisions.some((d) => d.action !== "none" || (d.item.status === "pruned" && !d.manifestEntry));
  if (mutated) {
    await writeSkillsManifest(targetDir, {
      schemaVersion: 1,
      frameworkVersion,
      managed: nextManaged,
    });
  }
}

function isHealthyReport(skills: readonly SkillSyncItem[], mode: "sync" | "status"): boolean {
  return mode === "status"
    ? skills.every((s) => s.status === "up-to-date" || s.status === "custom-preserved")
    : skills.every((s) => s.status !== "conflict");
}

function computeDecisions(
  upstreamSkills: ReadonlyMap<string, SkillSnapshot>,
  localSkills: ReadonlyMap<string, SkillSnapshot>,
  manifest: Awaited<ReturnType<typeof readSkillsManifest>>,
  flags: { readonly force: boolean; readonly prune: boolean; readonly timestamp: string },
): readonly PlanDecision[] {
  const allNames = new Set([
    ...upstreamSkills.keys(),
    ...localSkills.keys(),
    ...Object.keys(manifest?.managed ?? {}),
  ]);
  return [...allNames]
    .toSorted(compareText)
    .map((name) =>
      planSkill(
        name,
        upstreamSkills.get(name),
        localSkills.get(name),
        manifest?.managed[name],
        flags,
      ),
    );
}

async function runResolvedSync(
  input: SkillsSyncInput,
  mode: "sync" | "status",
  ctx: {
    targetDir: string;
    sourceDir: string;
    sourceIsSelf: boolean;
    claudeSymlink: ClaudeSymlinkResult;
  },
): Promise<SkillsSyncReport> {
  const { targetDir, sourceDir, sourceIsSelf, claudeSymlink } = ctx;
  const base = { cwd: input.cwd, targetDir, dryRun: input.dryRun, claudeSymlink };
  const [frameworkVersion, localSkills] = await Promise.all([
    resolveFrameworkVersion(sourceDir, CLI_VERSION),
    scanSkillsRoot(targetDir),
  ]);
  if (sourceIsSelf) {
    const skills: SkillSyncItem[] = [...localSkills.keys()].map((name) => ({
      name,
      status: "up-to-date",
      detail: "Source is target (.agents/skills); skipped self-copy",
    }));
    return { ...base, ok: true, sourceDir, sourceIsSelf: true, frameworkVersion, skills };
  }
  const [upstreamSkills, manifest] = await Promise.all([
    scanSkillsRoot(sourceDir),
    readSkillsManifest(targetDir),
  ]);
  const decisions = computeDecisions(upstreamSkills, localSkills, manifest, {
    force: mode === "sync" && input.force,
    prune: mode === "sync" && input.prune,
    timestamp: (input.now ?? (() => new Date().toISOString()))(),
  });
  if (mode === "sync" && !input.dryRun) {
    await persistDecisions(sourceDir, targetDir, decisions, manifest, frameworkVersion);
  }
  const skills = decisions.map((decision) => decision.item);
  return {
    ...base,
    ok: isHealthyReport(skills, mode),
    sourceDir,
    sourceIsSelf: false,
    frameworkVersion,
    skills,
  };
}

async function runSyncEngine(
  input: SkillsSyncInput,
  mode: "sync" | "status",
): Promise<SkillsSyncReport> {
  const targetDir = path.join(input.cwd, ".agents", "skills");
  const resolved = await resolveSkillsSource(input.cwd, targetDir, input.source);
  const claudeSymlink = await reconcileClaudeSymlink(input.cwd, targetDir, {
    apply: resolved.ok && mode === "sync" && !input.dryRun,
    skip: input.noClaudeSymlink,
  });
  if (!resolved.ok) {
    return {
      ok: false,
      cwd: input.cwd,
      sourceDir: null,
      targetDir,
      sourceIsSelf: false,
      dryRun: input.dryRun,
      frameworkVersion: CLI_VERSION,
      claudeSymlink,
      skills: [],
      error: resolved.error,
    };
  }
  return runResolvedSync(input, mode, {
    targetDir,
    sourceDir: resolved.sourceDir,
    sourceIsSelf: resolved.sourceIsSelf,
    claudeSymlink,
  });
}

export function syncSkills(input: SkillsSyncInput): Promise<SkillsSyncReport> {
  return runSyncEngine(input, "sync");
}

export function getSkillsStatus(
  input: Omit<SkillsSyncInput, "dryRun" | "force" | "prune">,
): Promise<SkillsSyncReport> {
  return runSyncEngine({ ...input, dryRun: true, force: false, prune: false }, "status");
}

export async function listSkills(cwd: string): Promise<SkillsListReport> {
  const targetDir = path.join(cwd, ".agents", "skills");
  const manifest = await readSkillsManifest(targetDir);
  const installed = await scanSkillsRoot(targetDir);
  const skills: SkillsListItem[] = [...installed.values()].map((snapshot) => {
    const entry = manifest?.managed[snapshot.name];
    const kind: SkillListKind = !entry
      ? "custom"
      : entry.sha256 === snapshot.sha256
        ? "managed"
        : "modified";
    const fileCount = Object.keys(snapshot.files).length;
    return entry
      ? { name: snapshot.name, kind, sha256: snapshot.sha256, fileCount, syncedAt: entry.syncedAt }
      : { name: snapshot.name, kind, sha256: snapshot.sha256, fileCount };
  });
  return { cwd, targetDir, frameworkVersion: manifest?.frameworkVersion ?? null, skills };
}
