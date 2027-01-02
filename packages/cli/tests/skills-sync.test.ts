import { existsSync } from "node:fs";
import { lstat, mkdir, readFile, readlink, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { SKILLS_MANIFEST_FILENAME, syncSkills } from "../src/commands/skills-sync.ts";

const tempDirs: string[] = [];

async function makeTempDir(prefix = "greyboxed-ws5-"): Promise<string> {
  const { mkdtemp } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join("/tmp", prefix));
  tempDirs.push(dir);
  return dir;
}

async function writeSkill(
  root: string,
  name: string,
  files: Readonly<Record<string, string>>,
): Promise<void> {
  const dir = path.join(root, name);
  await Promise.all(
    Object.entries(files).map(async ([rel, content]) => {
      const target = path.join(dir, rel);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, content, "utf8");
    }),
  );
}

const defaults = { dryRun: false, force: false, prune: false, noClaudeSymlink: false } as const;

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("skills sync engine", () => {
  it("performs fresh sync, writes manifest, creates .claude/skills symlink, and is idempotent", async () => {
    const upstream = await makeTempDir("greyboxed-ws5-upstream-");
    const project = await makeTempDir("greyboxed-ws5-project-");
    await writeSkill(upstream, "sim-change", { "SKILL.md": "# Sim Change v1\n" });
    await writeSkill(upstream, "assets", { "SKILL.md": "# Assets v1\n", "refs/guide.md": "1m\n" });

    const first = await syncSkills({ ...defaults, cwd: project, source: upstream });
    expect(first.ok).toBe(true);
    expect(first.claudeSymlink.status).toBe("created");
    expect(first.skills.map((s) => [s.name, s.status])).toEqual([
      ["assets", "added"],
      ["sim-change", "added"],
    ]);

    const linkPath = path.join(project, ".claude/skills");
    expect((await lstat(linkPath)).isSymbolicLink()).toBe(true);
    expect(await readlink(linkPath)).toBe("../.agents/skills");

    const manifestPath = path.join(project, ".agents/skills", SKILLS_MANIFEST_FILENAME);
    const manifestBefore = await readFile(manifestPath, "utf8");

    const second = await syncSkills({ ...defaults, cwd: project, source: upstream });
    expect(second.ok).toBe(true);
    expect(second.claudeSymlink.status).toBe("ok");
    expect(second.skills.every((s) => s.status === "up-to-date")).toBe(true);
    expect(await readFile(manifestPath, "utf8")).toBe(manifestBefore);
  });

  it("updates unmodified managed skill, adds new skill, and preserves custom skill", async () => {
    const upstream = await makeTempDir("greyboxed-ws5-upstream-");
    const project = await makeTempDir("greyboxed-ws5-project-");
    await writeSkill(upstream, "sim-change", { "SKILL.md": "# Sim v1\n" });
    await syncSkills({ ...defaults, cwd: project, source: upstream });

    await writeSkill(path.join(project, ".agents/skills"), "my-custom", {
      "SKILL.md": "# Custom\n",
    });
    await writeSkill(upstream, "sim-change", { "SKILL.md": "# Sim v2\n" });
    await writeSkill(upstream, "visual-debug", { "SKILL.md": "# Visual v1\n" });
    await writeSkill(upstream, "my-custom", { "SKILL.md": "# Collision\n" });

    const upgraded = await syncSkills({ ...defaults, cwd: project, source: upstream });
    expect(upgraded.ok).toBe(true);
    expect(upgraded.skills.map((s) => [s.name, s.status])).toEqual([
      ["my-custom", "custom-preserved"],
      ["sim-change", "updated"],
      ["visual-debug", "added"],
    ]);
    expect(await readFile(path.join(project, ".agents/skills/sim-change/SKILL.md"), "utf8")).toBe(
      "# Sim v2\n",
    );
    expect(await readFile(path.join(project, ".agents/skills/my-custom/SKILL.md"), "utf8")).toBe(
      "# Custom\n",
    );
  });

  it("protects locally edited or deleted managed skills until --force is passed", async () => {
    const upstream = await makeTempDir("greyboxed-ws5-upstream-");
    const project = await makeTempDir("greyboxed-ws5-project-");
    await writeSkill(upstream, "sim-change", { "SKILL.md": "# Sim v1\n" });
    await writeSkill(upstream, "assets", { "SKILL.md": "# Assets v1\n" });
    await syncSkills({ ...defaults, cwd: project, source: upstream });

    await writeFile(path.join(project, ".agents/skills/sim-change/SKILL.md"), "# Local\n", "utf8");
    await rm(path.join(project, ".agents/skills/assets"), { recursive: true, force: true });
    await writeSkill(upstream, "sim-change", { "SKILL.md": "# Sim v2\n" });

    const blocked = await syncSkills({ ...defaults, cwd: project, source: upstream });
    expect(blocked.ok).toBe(false);
    expect(blocked.skills.map((s) => [s.name, s.status])).toEqual([
      ["assets", "conflict"],
      ["sim-change", "conflict"],
    ]);
    expect(blocked.skills.every((s) => s.remediation?.includes("--force"))).toBe(true);
    expect(await readFile(path.join(project, ".agents/skills/sim-change/SKILL.md"), "utf8")).toBe(
      "# Local\n",
    );
    expect(existsSync(path.join(project, ".agents/skills/assets"))).toBe(false);

    const forced = await syncSkills({ ...defaults, cwd: project, source: upstream, force: true });
    expect(forced.ok).toBe(true);
    expect(await readFile(path.join(project, ".agents/skills/sim-change/SKILL.md"), "utf8")).toBe(
      "# Sim v2\n",
    );
    expect(existsSync(path.join(project, ".agents/skills/assets/SKILL.md"))).toBe(true);
  });

  it("performs zero disk writes on --dry-run and guards against self-copy", async () => {
    const upstream = await makeTempDir("greyboxed-ws5-upstream-");
    const project = await makeTempDir("greyboxed-ws5-project-");
    await writeSkill(upstream, "guardrails", { "SKILL.md": "# Guardrails\n" });

    const dry = await syncSkills({ ...defaults, cwd: project, source: upstream, dryRun: true });
    expect(dry.ok).toBe(true);
    expect(dry.skills[0]?.status).toBe("added");
    expect(existsSync(path.join(project, ".agents/skills"))).toBe(false);
    expect(existsSync(path.join(project, ".claude/skills"))).toBe(false);

    const selfRepo = await makeTempDir("greyboxed-ws5-self-");
    await writeSkill(selfRepo, "guardrails", { "SKILL.md": "# Repo Skill\n" });
    await writeSkill(path.join(selfRepo, ".agents/skills"), "guardrails", {
      "SKILL.md": "# Repo Skill\n",
    });
    const selfReport = await syncSkills({ ...defaults, cwd: selfRepo });
    expect(selfReport.ok).toBe(true);
    expect(selfReport.sourceIsSelf).toBe(true);
    expect(selfReport.skills[0]?.status).toBe("up-to-date");
    expect(existsSync(path.join(selfRepo, ".agents/skills", SKILLS_MANIFEST_FILENAME))).toBe(false);
  });

  it("prunes unmodified orphans and protects modified orphans without --force", async () => {
    const upstream = await makeTempDir("greyboxed-ws5-upstream-");
    const project = await makeTempDir("greyboxed-ws5-project-");
    await writeSkill(upstream, "old-clean", { "SKILL.md": "# Clean\n" });
    await writeSkill(upstream, "old-edited", { "SKILL.md": "# Edited\n" });
    await syncSkills({ ...defaults, cwd: project, source: upstream });

    await rm(path.join(upstream, "old-clean"), { recursive: true, force: true });
    await rm(path.join(upstream, "old-edited"), { recursive: true, force: true });
    await writeFile(path.join(project, ".agents/skills/old-edited/SKILL.md"), "# Note\n", "utf8");

    const reportOnly = await syncSkills({ ...defaults, cwd: project, source: upstream });
    expect(reportOnly.skills.map((s) => [s.name, s.status])).toEqual([
      ["old-clean", "orphaned"],
      ["old-edited", "conflict"],
    ]);
    expect(existsSync(path.join(project, ".agents/skills/old-clean"))).toBe(true);

    const pruned = await syncSkills({ ...defaults, cwd: project, source: upstream, prune: true });
    expect(pruned.ok).toBe(false);
    expect(pruned.skills.map((s) => [s.name, s.status])).toEqual([
      ["old-clean", "pruned"],
      ["old-edited", "conflict"],
    ]);
    expect(existsSync(path.join(project, ".agents/skills/old-clean"))).toBe(false);
    expect(existsSync(path.join(project, ".agents/skills/old-edited"))).toBe(true);

    const forcedPrune = await syncSkills({
      ...defaults,
      cwd: project,
      source: upstream,
      prune: true,
      force: true,
    });
    expect(forcedPrune.ok).toBe(true);
    expect(forcedPrune.skills[0]?.status).toBe("pruned");
    expect(existsSync(path.join(project, ".agents/skills/old-edited"))).toBe(false);
  });

  it("preserves real .claude/skills directory and respects --no-claude-symlink", async () => {
    const upstream = await makeTempDir("greyboxed-ws5-upstream-");
    const project = await makeTempDir("greyboxed-ws5-project-");
    await writeSkill(upstream, "assets", { "SKILL.md": "# Assets\n" });
    await mkdir(path.join(project, ".claude/skills/local-only"), { recursive: true });
    await writeFile(path.join(project, ".claude/skills/local-only/SKILL.md"), "# Keep\n", "utf8");

    const preserved = await syncSkills({ ...defaults, cwd: project, source: upstream });
    expect(preserved.ok).toBe(true);
    expect(preserved.claudeSymlink.status).toBe("preserved");
    expect(preserved.claudeSymlink.message).toContain("real");
    expect(existsSync(path.join(project, ".claude/skills/local-only/SKILL.md"))).toBe(true);

    const projectNoLink = await makeTempDir("greyboxed-ws5-nolink-");
    const skipped = await syncSkills({
      ...defaults,
      cwd: projectNoLink,
      source: upstream,
      noClaudeSymlink: true,
    });
    expect(skipped.claudeSymlink.status).toBe("skipped");
    expect(existsSync(path.join(projectNoLink, ".claude/skills"))).toBe(false);
  });
});
