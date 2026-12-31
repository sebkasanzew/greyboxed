import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VALID_NAME = /^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/;

export interface WorktreeTarget {
  readonly branch: string;
  readonly dirName: string;
}

export function parseWorktreeTarget(rawName: string): WorktreeTarget {
  const trimmed = rawName.trim();
  if (
    trimmed.length === 0 ||
    trimmed.includes("..") ||
    trimmed.endsWith("/") ||
    !VALID_NAME.test(trimmed)
  ) {
    throw new Error(
      `Invalid worktree name "${rawName}". Use alphanumeric characters, "-", "_", ".", or "/".`,
    );
  }
  const branch = trimmed.includes("/") ? trimmed : `feat/${trimmed}`;
  const dirName = trimmed.replaceAll("/", "-");
  return { branch, dirName };
}

export function resolveWorktreePath(repoRoot: string, dirName: string): string {
  return path.join(repoRoot, ".worktrees", dirName);
}

function resolveMainRepoRoot(): string {
  const commonDir = execFileSync(
    "git",
    ["rev-parse", "--path-format=absolute", "--git-common-dir"],
    { encoding: "utf8" },
  ).trim();
  return path.dirname(commonDir);
}

function branchExists(repoRoot: string, branch: string): boolean {
  try {
    execFileSync("git", ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`], {
      cwd: repoRoot,
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

function runInherited(command: string, args: readonly string[], cwd: string): void {
  execFileSync(command, [...args], { cwd, stdio: "inherit" });
}

function addWorktree(rawName: string, baseRef?: string): void {
  const repoRoot = resolveMainRepoRoot();
  const { branch, dirName } = parseWorktreeTarget(rawName);
  const worktreePath = resolveWorktreePath(repoRoot, dirName);

  mkdirSync(path.dirname(worktreePath), { recursive: true });

  if (branchExists(repoRoot, branch)) {
    runInherited("git", ["worktree", "add", worktreePath, branch], repoRoot);
  } else {
    const args = ["worktree", "add", "-b", branch, worktreePath];
    if (baseRef) args.push(baseRef);
    runInherited("git", args, repoRoot);
  }

  const rootEnv = path.join(repoRoot, ".env");
  const worktreeEnv = path.join(worktreePath, ".env");
  if (existsSync(rootEnv) && !existsSync(worktreeEnv)) {
    copyFileSync(rootEnv, worktreeEnv);
  }

  runInherited("pnpm", ["install", "--frozen-lockfile"], worktreePath);
  process.stdout.write(`worktree: ready at ${worktreePath} (branch ${branch})\n`);
}

function removeWorktree(rawName: string, force: boolean): void {
  const repoRoot = resolveMainRepoRoot();
  const { dirName } = parseWorktreeTarget(rawName);
  const worktreePath = resolveWorktreePath(repoRoot, dirName);
  const args = ["worktree", "remove"];
  if (force) args.push("--force");
  args.push(worktreePath);
  runInherited("git", args, repoRoot);
}

function listWorktrees(): void {
  runInherited("git", ["worktree", "list"], resolveMainRepoRoot());
}

function main(argv: readonly string[]): void {
  const [command, name, extra] = argv;
  if (command === "add" && name) {
    addWorktree(name, extra);
    return;
  }
  if (command === "remove" && name) {
    removeWorktree(name, extra === "--force");
    return;
  }
  if (command === "list") {
    listWorktrees();
    return;
  }
  process.stderr.write(
    [
      "Usage:",
      "  pnpm worktree:add <name> [base-ref]",
      "  pnpm worktree:remove <name> [--force]",
      "  pnpm worktree:list",
    ].join("\n") + "\n",
  );
  process.exitCode = 1;
}

const isEntrypoint =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  main(process.argv.slice(2));
}
