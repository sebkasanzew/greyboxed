import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";
import {
  checkConsumerGreyboxedDep,
  checkConsumerGuardrailPresets,
  checkConsumerSkillsAdvisory,
} from "./doctor-consumer.ts";
import {
  checkDependencyAlignment,
  type DoctorCheckResult,
  isRecord,
  readJsonFile,
} from "./doctor-deps.ts";
import type { PackageManager } from "./package-manager.ts";
import { isThinConsumerApp } from "./project-mode.ts";

export type { DoctorCheckResult };

export interface DoctorInput {
  readonly cwd: string;
  readonly nodeVersion?: string;
  readonly pnpmVersion?: string | null;
  readonly packageManager?: PackageManager;
}

export interface DoctorReport {
  readonly ok: boolean;
  readonly checks: readonly DoctorCheckResult[];
}

function parseMajor(version: string): number | null {
  const cleaned = version.startsWith("v") ? version.slice(1) : version;
  const num = Number.parseInt(cleaned.split(".")[0] ?? "", 10);
  return Number.isNaN(num) ? null : num;
}

function checkNodeRuntime(nodeVersion: string): DoctorCheckResult {
  const major = parseMajor(nodeVersion);
  if (major !== null && major >= 24) {
    return {
      id: "runtime.node",
      label: "Node runtime (>=24)",
      status: "ok",
      detail: `${nodeVersion} satisfies engines.node >=24`,
    };
  }
  return {
    id: "runtime.node",
    label: "Node runtime (>=24)",
    status: "fail",
    detail: `Detected ${nodeVersion}, expected Node >=24`,
    remediation: "Install Node 24+ (see .node-version) and re-run greyboxed doctor.",
  };
}

function readExpectedPnpm(rootPkg: Record<string, unknown> | null): string | null {
  const declared = rootPkg?.["packageManager"];
  return typeof declared === "string" && declared.startsWith("pnpm@") ? declared.slice(5) : null;
}

function checkPnpmRuntime(
  rootPkg: Record<string, unknown> | null,
  pnpmVersion: string | null | undefined,
): DoctorCheckResult {
  const expected = readExpectedPnpm(rootPkg);
  if (!pnpmVersion) {
    return {
      id: "runtime.pnpm",
      label: "pnpm version",
      status: "warn",
      detail: expected ? `pnpm unavailable (expected ${expected})` : "pnpm version unavailable",
      remediation: "Enable corepack or install pnpm matching packageManager in package.json.",
    };
  }
  if (expected && pnpmVersion !== expected) {
    return {
      id: "runtime.pnpm",
      label: "pnpm version",
      status: "warn",
      detail: `Running pnpm ${pnpmVersion}, packageManager pins ${expected}`,
      remediation: `Run \`corepack use pnpm@${expected}\` to align versions.`,
    };
  }
  return {
    id: "runtime.pnpm",
    label: "pnpm version",
    status: "ok",
    detail: expected ? `pnpm ${pnpmVersion} matches packageManager` : `pnpm ${pnpmVersion}`,
  };
}

function checkRootPackageJson(rootPkg: Record<string, unknown> | null): DoctorCheckResult {
  if (!rootPkg) {
    return {
      id: "config.package-json",
      label: "Root package.json",
      status: "fail",
      detail: "Missing or invalid package.json",
      remediation: "Run greyboxed doctor from a valid greyboxed workspace root.",
    };
  }
  const issues: string[] = [];
  if (rootPkg["type"] !== "module") issues.push('expected "type": "module"');
  const scripts = isRecord(rootPkg["scripts"]) ? rootPkg["scripts"] : {};
  for (const name of ["dev", "build", "check:fast", "check:full"]) {
    if (typeof scripts[name] !== "string") issues.push(`missing script "${name}"`);
  }
  if (issues.length === 0) {
    return {
      id: "config.package-json",
      label: "Root package.json",
      status: "ok",
      detail: "ESM package with required scripts present",
    };
  }
  return {
    id: "config.package-json",
    label: "Root package.json",
    status: "fail",
    detail: issues.join("; "),
    remediation: 'Set "type": "module" and define dev, build, check:fast, check:full scripts.',
  };
}

async function checkGuardrails(cwd: string): Promise<DoctorCheckResult> {
  const required = ["tsconfig.base.json", ".oxlintrc.json", "biome.json", "fallow.config.ts"];
  const missing = required.filter((rel) => !existsSync(path.join(cwd, rel)));
  const rulesDir = path.join(cwd, "packages", "guardrails", "rules");
  const hasRules =
    existsSync(rulesDir) && (await readdir(rulesDir)).some((f) => f.endsWith(".yml"));
  if (!hasRules) missing.push("packages/guardrails/rules/*.yml");
  if (missing.length === 0) {
    return {
      id: "config.guardrails",
      label: "Guardrail configs",
      status: "ok",
      detail: "tsconfig.base, oxlint, biome, fallow, and ast-grep rules present",
    };
  }
  return {
    id: "config.guardrails",
    label: "Guardrail configs",
    status: "fail",
    detail: `Missing: ${missing.join(", ")}`,
    remediation: "Restore missing guardrail configuration files from the greyboxed template.",
  };
}

async function checkAssetContracts(cwd: string): Promise<DoctorCheckResult> {
  const targets = [
    "assets/art-bible.json",
    "packages/app/public/assets/colliders.manifest.json",
    "packages/app/public/assets/props.manifest.json",
  ];
  const statuses = await Promise.all(
    targets.map(async (rel) => {
      const full = path.join(cwd, rel);
      if (!existsSync(full)) return { rel, state: "missing" as const };
      return {
        rel,
        state: (await readJsonFile(full)) === null ? ("invalid" as const) : ("ok" as const),
      };
    }),
  );
  const missing = statuses.filter((s) => s.state === "missing").map((s) => s.rel);
  const invalid = statuses.filter((s) => s.state === "invalid").map((s) => s.rel);
  if (missing.length === 0 && invalid.length === 0) {
    return {
      id: "assets.contracts",
      label: "Asset contracts",
      status: "ok",
      detail: "art-bible.json and collider/prop manifests are valid JSON",
    };
  }
  const detail = [
    missing.length > 0 ? `missing: ${missing.join(", ")}` : "",
    invalid.length > 0 ? `invalid JSON: ${invalid.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("; ");
  return {
    id: "assets.contracts",
    label: "Asset contracts",
    status: "fail",
    detail,
    remediation: "Run `greyboxed assets build` and `greyboxed assets validate`.",
  };
}

export async function runDoctor(input: DoctorInput): Promise<DoctorReport> {
  const rootPkg = await readJsonFile(path.join(input.cwd, "package.json"));
  const pm: PackageManager = input.packageManager ?? "pnpm";
  if (isThinConsumerApp(input.cwd)) {
    const pmCheck: DoctorCheckResult =
      pm === "pnpm"
        ? checkPnpmRuntime(rootPkg, input.pnpmVersion)
        : {
            id: "runtime.pm",
            label: "Package manager",
            status: "ok",
            detail: `Detected ${pm}`,
          };
    const checks = await Promise.all([
      Promise.resolve(checkNodeRuntime(input.nodeVersion ?? process.version)),
      Promise.resolve(pmCheck),
      checkConsumerGreyboxedDep(input.cwd, pm),
      checkConsumerGuardrailPresets(input.cwd, pm),
      checkConsumerSkillsAdvisory(input.cwd, pm),
    ]);
    return { ok: checks.every((check) => check.status !== "fail"), checks };
  }
  const checks = await Promise.all([
    Promise.resolve(checkNodeRuntime(input.nodeVersion ?? process.version)),
    Promise.resolve(checkPnpmRuntime(rootPkg, input.pnpmVersion)),
    Promise.resolve(checkRootPackageJson(rootPkg)),
    checkGuardrails(input.cwd),
    checkAssetContracts(input.cwd),
    checkDependencyAlignment(input.cwd),
  ]);
  return { ok: checks.every((check) => check.status !== "fail"), checks };
}
