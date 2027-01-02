import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import { isRecord, readJsonFile } from "./doctor-deps.ts";

export const SKILLS_MANIFEST_FILENAME = ".greyboxed-skills.json";
const SKILLS_MANIFEST_SCHEMA_VERSION = 1;

export interface ManagedSkillEntry {
  readonly sha256: string;
  readonly files: Readonly<Record<string, string>>;
  readonly syncedAt: string;
}

export interface SkillsManifest {
  readonly schemaVersion: 1;
  readonly frameworkVersion: string;
  readonly managed: Readonly<Record<string, ManagedSkillEntry>>;
}

export interface SkillSnapshot {
  readonly name: string;
  readonly sha256: string;
  readonly files: Readonly<Record<string, string>>;
}

export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

async function collectFiles(baseDir: string, currentDir: string): Promise<string[]> {
  const entries = await readdir(currentDir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) return collectFiles(baseDir, fullPath);
      if (entry.isFile()) return [path.relative(baseDir, fullPath).split(path.sep).join("/")];
      return [];
    }),
  );
  return nested.flat();
}

async function hashSkillDirectory(name: string, skillDir: string): Promise<SkillSnapshot> {
  const relPaths = (await collectFiles(skillDir, skillDir)).toSorted(compareText);
  const hashed = await Promise.all(
    relPaths.map(async (rel) => {
      const content = await readFile(path.join(skillDir, rel));
      return [rel, createHash("sha256").update(content).digest("hex")] as const;
    }),
  );

  const files: Record<string, string> = {};
  const aggregate = createHash("sha256");
  for (const [rel, fileHash] of hashed) {
    files[rel] = fileHash;
    aggregate.update(`${rel}:${fileHash}\n`);
  }

  return { name, sha256: aggregate.digest("hex"), files };
}

export async function scanSkillsRoot(rootDir: string): Promise<ReadonlyMap<string, SkillSnapshot>> {
  const result = new Map<string, SkillSnapshot>();
  if (!existsSync(rootDir)) return result;
  const entries = (await readdir(rootDir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .toSorted((a, b) => compareText(a.name, b.name));
  const snapshots = await Promise.all(
    entries.map((entry) => hashSkillDirectory(entry.name, path.join(rootDir, entry.name))),
  );
  for (const snapshot of snapshots) {
    result.set(snapshot.name, snapshot);
  }
  return result;
}

function parseManagedEntry(raw: unknown): ManagedSkillEntry | null {
  if (!isRecord(raw)) return null;
  const sha256 = raw["sha256"];
  const syncedAt = raw["syncedAt"];
  const rawFiles = raw["files"];
  if (typeof sha256 !== "string" || typeof syncedAt !== "string" || !isRecord(rawFiles)) {
    return null;
  }
  const files: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawFiles)) {
    if (typeof value === "string") files[key] = value;
  }
  return { sha256, files, syncedAt };
}

export async function readSkillsManifest(targetDir: string): Promise<SkillsManifest | null> {
  const manifestPath = path.join(targetDir, SKILLS_MANIFEST_FILENAME);
  const raw = await readJsonFile(manifestPath);
  if (!raw || raw["schemaVersion"] !== SKILLS_MANIFEST_SCHEMA_VERSION) return null;
  const frameworkVersion =
    typeof raw["frameworkVersion"] === "string" ? raw["frameworkVersion"] : "0.1.0";
  const rawManaged = raw["managed"];
  const managed: Record<string, ManagedSkillEntry> = {};
  if (isRecord(rawManaged)) {
    for (const [name, entry] of Object.entries(rawManaged)) {
      const parsed = parseManagedEntry(entry);
      if (parsed) managed[name] = parsed;
    }
  }
  return { schemaVersion: 1, frameworkVersion, managed };
}

export async function writeSkillsManifest(
  targetDir: string,
  manifest: SkillsManifest,
): Promise<void> {
  await mkdir(targetDir, { recursive: true });
  const sortedManaged: Record<string, ManagedSkillEntry> = {};
  for (const name of Object.keys(manifest.managed).toSorted(compareText)) {
    const entry = manifest.managed[name];
    if (entry) sortedManaged[name] = entry;
  }
  const payload: SkillsManifest = {
    schemaVersion: 1,
    frameworkVersion: manifest.frameworkVersion,
    managed: sortedManaged,
  };
  await writeFile(
    path.join(targetDir, SKILLS_MANIFEST_FILENAME),
    `${JSON.stringify(payload, null, 2)}\n`,
    "utf8",
  );
}

export async function resolveFrameworkVersion(
  sourceDir: string,
  fallbackVersion: string,
): Promise<string> {
  const parentPkg = await readJsonFile(path.resolve(sourceDir, "..", "package.json"));
  const version = parentPkg?.["version"];
  return typeof version === "string" && version.length > 0 ? version : fallbackVersion;
}

export async function canonicalPath(filePath: string): Promise<string> {
  try {
    return await realpath(filePath);
  } catch {
    return path.resolve(filePath);
  }
}
