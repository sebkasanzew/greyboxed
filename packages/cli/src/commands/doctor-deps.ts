import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { StepStatus } from "../core/events.ts";

export interface DoctorCheckResult {
  readonly id: string;
  readonly label: string;
  readonly status: StepStatus;
  readonly detail: string;
  readonly remediation?: string;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function readJsonFile(filePath: string): Promise<Record<string, unknown> | null> {
  if (!existsSync(filePath)) return null;
  try {
    const parsed: unknown = JSON.parse(await readFile(filePath, "utf8"));
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function hasDependency(pkg: Record<string, unknown>, depName: string): boolean {
  const deps = isRecord(pkg["dependencies"]) ? pkg["dependencies"] : {};
  const devDeps = isRecord(pkg["devDependencies"]) ? pkg["devDependencies"] : {};
  return depName in deps || depName in devDeps;
}

function collectIsolationIssues(name: string, pkg: Record<string, unknown> | null): string[] {
  if (!pkg) return [];
  const issues: string[] = [];
  if (hasDependency(pkg, "three") && name !== "render-three") {
    issues.push(`three found in packages/${name}`);
  }
  if (hasDependency(pkg, "@dimforge/rapier3d-deterministic-compat") && name !== "sim") {
    issues.push(`rapier found in packages/${name}`);
  }
  return issues;
}

export async function checkDependencyAlignment(cwd: string): Promise<DoctorCheckResult> {
  const packagesDir = path.join(cwd, "packages");
  if (!existsSync(packagesDir)) {
    return {
      id: "deps.alignment",
      label: "Rapier/Three isolation",
      status: "skip",
      detail: "No packages/ directory found",
    };
  }
  const entries = (await readdir(packagesDir, { withFileTypes: true })).filter((e) =>
    e.isDirectory(),
  );
  const loaded = await Promise.all(
    entries.map(async (entry) => ({
      name: entry.name,
      pkg: await readJsonFile(path.join(packagesDir, entry.name, "package.json")),
    })),
  );
  const issues = loaded.flatMap(({ name, pkg }) => collectIsolationIssues(name, pkg));
  if (issues.length > 0) {
    return {
      id: "deps.alignment",
      label: "Rapier/Three isolation",
      status: "fail",
      detail: issues.join("; "),
      remediation:
        "Restrict `three` to @greyboxed/render-three and `@dimforge/rapier3d-deterministic-compat` to @greyboxed/sim.",
    };
  }
  return {
    id: "deps.alignment",
    label: "Rapier/Three isolation",
    status: "ok",
    detail: "three and Rapier remain isolated to render-three and sim",
  };
}
