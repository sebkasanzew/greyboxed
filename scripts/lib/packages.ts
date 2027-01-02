import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { isRecord, parseJsonUnknown, readRecord, readString } from "./json-guards.ts";

const EXPECTED_REPOSITORY_URL = "git+https://github.com/sebkasanzew/greyboxed.git";

const DEP_SECTIONS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
] as const;

export interface PublishablePackage {
  readonly name: string;
  readonly version: string;
  readonly dirName: string;
  readonly dirPath: string;
  readonly private: boolean;
  readonly entries: Readonly<Record<string, string>>;
  readonly externalDeps: readonly string[];
  readonly tsconfigPath: string;
}

interface ManifestValidationResult {
  readonly ok: boolean;
  readonly errors: readonly string[];
}

export function findWorkspaceProtocolRefs(manifest: Record<string, unknown>): readonly string[] {
  const refs: string[] = [];
  for (const section of DEP_SECTIONS) {
    const deps = readRecord(manifest, section);
    if (!deps) continue;
    for (const [pkg, spec] of Object.entries(deps)) {
      if (typeof spec === "string" && spec.startsWith("workspace:")) {
        refs.push(`${section}:${pkg}@${spec}`);
      }
    }
  }
  return refs;
}

function validateExportLeaf(
  value: string,
  keyPath: string,
  errors: string[],
  isTypesBranch: boolean,
): void {
  if (!value.startsWith("./dist/")) {
    errors.push(`exports[${keyPath}] target "${value}" must point inside ./dist/`);
  }
  const isTsRuntime = !isTypesBranch && (value.endsWith(".ts") || value.endsWith(".mts"));
  if (isTsRuntime) {
    errors.push(`exports[${keyPath}] runtime target "${value}" must not point to TypeScript`);
  }
}

function collectExportTargets(
  value: unknown,
  keyPath: string,
  errors: string[],
  isTypesBranch: boolean,
): void {
  if (typeof value === "string") {
    validateExportLeaf(value, keyPath, errors, isTypesBranch);
    return;
  }
  if (!isRecord(value)) return;
  for (const [k, v] of Object.entries(value)) {
    const nextPath = keyPath ? `${keyPath}.${k}` : k;
    collectExportTargets(v, nextPath, errors, isTypesBranch || k === "types");
  }
}

export function validatePackedManifest(
  manifest: Record<string, unknown>,
  expectedName: string,
): ManifestValidationResult {
  const errors: string[] = [];

  const name = readString(manifest, "name");
  if (name !== expectedName) {
    errors.push(`Expected name ${expectedName}, got ${name ?? "<missing>"}`);
  }

  if (readString(manifest, "type") !== "module") {
    errors.push('Packed manifest must declare type: "module"');
  }

  if (!readString(manifest, "license")) {
    errors.push("Packed manifest must declare a license field");
  }

  const repository = readRecord(manifest, "repository");
  const repoUrl = repository ? readString(repository, "url") : undefined;
  if (!repoUrl) {
    errors.push("Packed manifest must declare repository.url for OIDC provenance");
  } else if (repoUrl !== EXPECTED_REPOSITORY_URL) {
    errors.push(
      `Packed manifest repository.url "${repoUrl}" must exactly match "${EXPECTED_REPOSITORY_URL}" (case-sensitive for OIDC provenance)`,
    );
  }

  for (const ref of findWorkspaceProtocolRefs(manifest)) {
    errors.push(`Unrewritten workspace protocol dependency: ${ref}`);
  }

  const exportsField = readRecord(manifest, "exports");
  if (!exportsField) {
    errors.push("Packed manifest must declare an exports map");
  } else {
    for (const [subpath, target] of Object.entries(exportsField)) {
      collectExportTargets(target, subpath, errors, false);
    }
  }

  return { ok: errors.length === 0, errors };
}

function mapExportKeyToEntryName(exportKey: string): string {
  if (exportKey === ".") return "index";
  return exportKey.replace(/^\.\//, "");
}

function collectExternalDeps(manifest: Record<string, unknown>): readonly string[] {
  const externals = new Set<string>();
  for (const section of ["dependencies", "peerDependencies", "optionalDependencies"] as const) {
    const deps = readRecord(manifest, section);
    if (!deps) continue;
    for (const dep of Object.keys(deps)) {
      externals.add(dep);
    }
  }
  return [...externals].toSorted();
}

function buildEntryMap(
  name: string,
  exportsField: Record<string, unknown>,
): Record<string, string> {
  const entryMap: Record<string, string> = {};
  for (const [exportKey, target] of Object.entries(exportsField)) {
    if (typeof target !== "string") {
      throw new Error(`Expected source export string for ${name}["${exportKey}"]`);
    }
    entryMap[mapExportKeyToEntryName(exportKey)] = target.replace(/^\.\//, "");
  }
  return entryMap;
}

function readPublishablePackage(
  repoRoot: string,
  dirPath: string,
  dirName: string,
): PublishablePackage | undefined {
  const pkgJsonPath = path.join(dirPath, "package.json");
  if (!existsSync(pkgJsonPath)) return undefined;

  const parsed = parseJsonUnknown(readFileSync(pkgJsonPath, "utf8"));
  if (!isRecord(parsed) || !readRecord(parsed, "publishConfig")) return undefined;

  const name = readString(parsed, "name");
  const version = readString(parsed, "version");
  const exportsField = readRecord(parsed, "exports");
  if (!name || !version || !exportsField) {
    throw new Error(`Publishable package at ${pkgJsonPath} is missing name, version, or exports`);
  }

  const entryMap = buildEntryMap(name, exportsField);
  // Packages with entries outside src/ (e.g. @greyboxed/contracts testing/) emit types
  // using the root tsconfig.json, which includes packages/*/testing/**/*.ts.
  const hasNonSrcEntry = Object.values(entryMap).some((file) => !file.startsWith("src/"));
  const tsconfigPath = hasNonSrcEntry
    ? path.join(repoRoot, "tsconfig.json")
    : path.join(dirPath, "tsconfig.json");

  return {
    name,
    version,
    dirName,
    dirPath,
    private: parsed["private"] === true,
    entries: entryMap,
    externalDeps: collectExternalDeps(parsed),
    tsconfigPath,
  };
}

export function resolvePublishablePackages(repoRoot: string): readonly PublishablePackage[] {
  const packagesDir = path.join(repoRoot, "packages");
  const dirNames = readdirSync(packagesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .toSorted();

  const resolved: PublishablePackage[] = [];
  for (const dirName of dirNames) {
    const pkg = readPublishablePackage(repoRoot, path.join(packagesDir, dirName), dirName);
    if (pkg) {
      resolved.push(pkg);
    }
  }
  return resolved;
}
