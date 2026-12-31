import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseWorktreeTarget, resolveWorktreePath } from "../worktree.ts";

describe("worktree helpers", () => {
  it("prefixes plain names with feat/ for the branch name", () => {
    expect(parseWorktreeTarget("camera-shake")).toEqual({
      branch: "feat/camera-shake",
      dirName: "camera-shake",
    });
  });

  it("preserves explicit branch prefixes and flattens slashes in the directory name", () => {
    expect(parseWorktreeTarget("fix/audio-clip")).toEqual({
      branch: "fix/audio-clip",
      dirName: "fix-audio-clip",
    });
  });

  it("rejects empty or path-traversal names", () => {
    expect(() => parseWorktreeTarget("")).toThrow();
    expect(() => parseWorktreeTarget("../escape")).toThrow();
    expect(() => parseWorktreeTarget("feat/")).toThrow();
  });

  it("resolves worktrees under .worktrees inside the main repo root", () => {
    expect(resolveWorktreePath("/repo", "camera-shake")).toBe(
      path.join("/repo", ".worktrees", "camera-shake"),
    );
  });
});
