import { existsSync } from "node:fs";
import path from "node:path";
import { type DoctorCheckResult, readJsonFile } from "./doctor-deps.ts";
import { formatPmExecHint, type PackageManager } from "./package-manager.ts";
import { getSkillsStatus } from "./skills-sync.ts";

export async function checkConsumerGreyboxedDep(
  cwd: string,
  pm: PackageManager = "pnpm",
): Promise<DoctorCheckResult> {
  const pkgPath = path.join(cwd, "node_modules/greyboxed/package.json");
  const installedPkg = await readJsonFile(pkgPath);
  const installedVersion =
    installedPkg && typeof installedPkg["version"] === "string" ? installedPkg["version"] : null;
  if (!installedVersion) {
    return {
      id: "deps.greyboxed",
      label: "greyboxed package",
      status: "fail",
      detail: "node_modules/greyboxed/package.json not found",
      remediation: `Run \`${pm} install\` to install greyboxed.`,
    };
  }
  return {
    id: "deps.greyboxed",
    label: "greyboxed package",
    status: "ok",
    detail: `greyboxed@${installedVersion} installed`,
  };
}

export async function checkConsumerGuardrailPresets(
  cwd: string,
  pm: PackageManager = "pnpm",
): Promise<DoctorCheckResult> {
  const requiredLocal = ["greyboxed.config.ts", "tsconfig.json", "biome.json", ".gitignore"];
  const requiredPackaged = [
    "node_modules/greyboxed/presets/oxlint.preset.json",
    "node_modules/greyboxed/presets/biome.preset.json",
    "node_modules/greyboxed/presets/tsconfig.preset.json",
    "node_modules/greyboxed/sgconfig.yml",
  ];
  const missing = [...requiredLocal, ...requiredPackaged].filter(
    (rel) => !existsSync(path.join(cwd, rel)),
  );
  if (missing.length === 0) {
    return {
      id: "config.guardrails",
      label: "Guardrail presets",
      status: "ok",
      detail: "greyboxed.config.ts, local configs, and packaged presets present",
    };
  }
  return {
    id: "config.guardrails",
    label: "Guardrail presets",
    status: "fail",
    detail: `Missing: ${missing.join(", ")}`,
    remediation: `Run \`${pm} install\` and restore missing config files from create-greyboxed.`,
  };
}

export async function checkConsumerSkillsAdvisory(
  cwd: string,
  pm: PackageManager = "pnpm",
): Promise<DoctorCheckResult> {
  const skillsDir = path.join(cwd, ".agents", "skills");
  if (!existsSync(skillsDir)) {
    return {
      id: "skills.status",
      label: "Agent skills sync",
      status: "skip",
      detail: "No .agents/skills directory yet",
      remediation: `Run \`${formatPmExecHint(pm, "greyboxed skills sync")}\` to install bundled skills.`,
    };
  }
  const status = await getSkillsStatus({ cwd, noClaudeSymlink: true });
  if (status.ok) {
    return {
      id: "skills.status",
      label: "Agent skills sync",
      status: "ok",
      detail: `${status.skills.length} skill(s) synced with greyboxed@${status.frameworkVersion}`,
    };
  }
  const outdated = status.skills.filter(
    (s) => s.status !== "up-to-date" && s.status !== "custom-preserved",
  ).length;
  return {
    id: "skills.status",
    label: "Agent skills sync",
    status: "warn",
    detail: `${outdated} skill(s) out of sync`,
    remediation: `Run \`${formatPmExecHint(pm, "greyboxed skills sync")}\` to reconcile managed skills.`,
  };
}
