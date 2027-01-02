import { existsSync } from "node:fs";
import path from "node:path";
import { type DoctorCheckResult, readJsonFile } from "./doctor-deps.ts";

export async function checkConsumerGreyboxedDep(cwd: string): Promise<DoctorCheckResult> {
  const installedPkg = await readJsonFile(path.join(cwd, "node_modules/greyboxed/package.json"));
  const installedVersion =
    installedPkg && typeof installedPkg["version"] === "string" ? installedPkg["version"] : null;
  if (!installedVersion) {
    return {
      id: "deps.greyboxed",
      label: "greyboxed package",
      status: "fail",
      detail: "node_modules/greyboxed/package.json not found",
      remediation: "Run `pnpm install` to install the greyboxed framework package.",
    };
  }
  return {
    id: "deps.greyboxed",
    label: "greyboxed package",
    status: "ok",
    detail: `greyboxed@${installedVersion} installed`,
  };
}

export async function checkConsumerGuardrailPresets(cwd: string): Promise<DoctorCheckResult> {
  const requiredLocal = [
    "greyboxed.config.ts",
    "tsconfig.json",
    "biome.json",
    "fallow.config.ts",
    ".gitignore",
  ];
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
      detail: "greyboxed config, consumer configs, and packaged presets present",
    };
  }
  return {
    id: "config.guardrails",
    label: "Guardrail presets",
    status: "fail",
    detail: `Missing: ${missing.join(", ")}`,
    remediation: "Run `pnpm install` and restore missing config files from create-greyboxed.",
  };
}
