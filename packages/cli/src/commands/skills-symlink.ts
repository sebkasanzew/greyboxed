import { lstat, mkdir, readlink, symlink } from "node:fs/promises";
import path from "node:path";
import { canonicalPath } from "./skills-manifest.ts";

export type ClaudeSymlinkStatus = "ok" | "created" | "preserved" | "missing" | "skipped";

export interface ClaudeSymlinkResult {
  readonly status: ClaudeSymlinkStatus;
  readonly path: string;
  readonly target: string;
  readonly message: string;
}

const CLAUDE_SYMLINK_TARGET = "../.agents/skills";

function isMissingError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error.code === "ENOENT" || error.code === "ENOTDIR")
  );
}

export async function reconcileClaudeSymlink(
  cwd: string,
  targetDir: string,
  options: { readonly apply: boolean; readonly skip: boolean },
): Promise<ClaudeSymlinkResult> {
  const linkPath = path.join(cwd, ".claude", "skills");
  if (options.skip) {
    return {
      status: "skipped",
      path: linkPath,
      target: CLAUDE_SYMLINK_TARGET,
      message: "Skipped .claude/skills symlink (--no-claude-symlink)",
    };
  }

  try {
    const stat = await lstat(linkPath);
    if (!stat.isSymbolicLink()) {
      return {
        status: "preserved",
        path: linkPath,
        target: CLAUDE_SYMLINK_TARGET,
        message: "Preserved existing real .claude/skills directory/file (not a symlink)",
      };
    }
    const existingTarget = await readlink(linkPath);
    const resolvedExisting = await canonicalPath(
      path.resolve(path.dirname(linkPath), existingTarget),
    );
    const resolvedExpected = await canonicalPath(targetDir);
    if (existingTarget === CLAUDE_SYMLINK_TARGET || resolvedExisting === resolvedExpected) {
      return {
        status: "ok",
        path: linkPath,
        target: existingTarget,
        message: `.claude/skills -> ${existingTarget}`,
      };
    }
    return {
      status: "preserved",
      path: linkPath,
      target: existingTarget,
      message: `Preserved custom .claude/skills symlink pointing to ${existingTarget}`,
    };
  } catch (error) {
    if (!isMissingError(error)) {
      const detail = error instanceof Error ? error.message : String(error);
      return {
        status: "preserved",
        path: linkPath,
        target: CLAUDE_SYMLINK_TARGET,
        message: `Could not inspect .claude/skills: ${detail}`,
      };
    }
  }

  if (!options.apply) {
    return {
      status: "missing",
      path: linkPath,
      target: CLAUDE_SYMLINK_TARGET,
      message: `Would link .claude/skills -> ${CLAUDE_SYMLINK_TARGET}`,
    };
  }

  await mkdir(path.dirname(linkPath), { recursive: true });
  await symlink(CLAUDE_SYMLINK_TARGET, linkPath);
  return {
    status: "created",
    path: linkPath,
    target: CLAUDE_SYMLINK_TARGET,
    message: `Created symlink .claude/skills -> ${CLAUDE_SYMLINK_TARGET}`,
  };
}
