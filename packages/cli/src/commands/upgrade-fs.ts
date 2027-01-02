import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { CodemodDefinition } from "./upgrade-types.ts";

const execFileAsync = promisify(execFile);

const IGNORED_DIRS = new Set([
  ".git",
  ".stryker-tmp",
  ".worktrees",
  "coverage",
  "dist",
  "node_modules",
  "reports",
]);

interface Semver {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

export function parseSemver(raw: string): Semver | null {
  const cleaned = raw.startsWith("v") ? raw.slice(1) : raw;
  const parts = cleaned.split(".");
  if (parts.length !== 3) return null;
  const major = Number.parseInt(parts[0] ?? "", 10);
  const minor = Number.parseInt(parts[1] ?? "", 10);
  const patchText = parts[2] ?? "";
  const patch = patchText === "x" || patchText === "*" ? 0 : Number.parseInt(patchText, 10);
  if ([major, minor, patch].some((n) => Number.isNaN(n) || n < 0)) return null;
  return { major, minor, patch };
}

function compareSemver(a: Semver, b: Semver): number {
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  return a.patch - b.patch;
}

export function matchesUpgradeWindow(
  codemod: CodemodDefinition,
  fromVer: string,
  toVer: string,
): boolean {
  const from = parseSemver(fromVer);
  const to = parseSemver(toVer);
  const target = parseSemver(codemod.toVersion);
  if (!from || !to || !target) return true;
  return compareSemver(target, from) > 0 && compareSemver(target, to) <= 0;
}

export async function listWorkspaceFiles(root: string): Promise<readonly string[]> {
  const walk = async (dir: string, prefix: string): Promise<string[]> => {
    const entries = await readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    const nested = await Promise.all(
      entries.map(async (entry): Promise<string[]> => {
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          return IGNORED_DIRS.has(entry.name) ? [] : walk(path.join(dir, entry.name), rel);
        }
        return entry.isFile() ? [rel] : [];
      }),
    );
    return nested.flat();
  };
  return walk(root, "");
}

export function cleanGitEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith("GIT_")) env[key] = value;
  }
  return env;
}

export async function detectGitDirty(cwd: string): Promise<boolean> {
  const env = cleanGitEnv();
  try {
    await execFileAsync("git", ["rev-parse", "--is-inside-work-tree"], { cwd, env });
  } catch {
    return false;
  }
  try {
    const { stdout } = await execFileAsync("git", ["status", "--porcelain"], { cwd, env });
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}
