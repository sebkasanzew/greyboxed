import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolveAppHtmlInputs } from "../vite.config";

const tempDirs: string[] = [];

function createTempAppDir(
  files: readonly string[],
  exampleFiles: readonly string[] = [],
  dirs: readonly string[] = [],
): string {
  const dir = mkdtempSync(path.join(tmpdir(), "greyboxed-vite-inputs-"));
  tempDirs.push(dir);
  for (const file of files) {
    writeFileSync(path.join(dir, file), "<!doctype html><html><body></body></html>");
  }
  if (exampleFiles.length > 0) {
    const examplesDir = path.join(dir, "examples");
    mkdirSync(examplesDir);
    for (const file of exampleFiles) {
      writeFileSync(path.join(examplesDir, file), "<!doctype html><html><body></body></html>");
    }
  }
  for (const subdir of dirs) {
    mkdirSync(path.join(dir, subdir), { recursive: true });
  }
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("resolveAppHtmlInputs", () => {
  it("discovers index.html and examples/*.html while excluding preview.html, root playground/extras, and nested dirs", () => {
    const appDir = createTempAppDir(
      ["index.html", "preview.html", "playground-legacy.html", "other.html", "notes.txt"],
      ["ui-sdk.html", "camera-raycast.html", "index.html", "preview.html", "notes.md"],
      ["examples/nested.html", "examples/sub"],
    );
    writeFileSync(
      path.join(appDir, "examples/sub/nested.html"),
      "<!doctype html><html><body></body></html>",
    );

    const inputs = resolveAppHtmlInputs(appDir);

    expect(inputs).toEqual({
      index: path.join(appDir, "index.html"),
      "examples/camera-raycast": path.join(appDir, "examples/camera-raycast.html"),
      "examples/index": path.join(appDir, "examples/index.html"),
      "examples/ui-sdk": path.join(appDir, "examples/ui-sdk.html"),
    });
    expect(Object.keys(inputs)).toEqual([
      "index",
      "examples/camera-raycast",
      "examples/index",
      "examples/ui-sdk",
    ]);
  });

  it("returns only index.html cleanly when examples/ directory does not exist", () => {
    const appDir = createTempAppDir(["index.html", "preview.html"]);

    expect(resolveAppHtmlInputs(appDir)).toEqual({
      index: path.join(appDir, "index.html"),
    });
  });

  it("discovers optional examples/*.html entries only when examples/ exists", () => {
    const appDir = createTempAppDir(
      ["index.html"],
      ["input-showcase.html", "notes.md"],
      ["examples/levels"],
    );

    const inputs = resolveAppHtmlInputs(appDir);

    expect(inputs).toEqual({
      index: path.join(appDir, "index.html"),
      "examples/input-showcase": path.join(appDir, "examples/input-showcase.html"),
    });
  });

  it("discovers optional examples/*.html entries under examples/<stem> and ignores subdirs/non-html", () => {
    const appDir = createTempAppDir(["index.html", "playground-foo.html"], ["examples"]);
    writeFileSync(
      path.join(appDir, "examples", "replay-inspector.html"),
      "<!doctype html><html><body></body></html>",
    );
    writeFileSync(path.join(appDir, "examples", "notes.txt"), "hello");
    mkdirSync(path.join(appDir, "examples", "nested.html"));

    const inputs = resolveAppHtmlInputs(appDir);

    expect(inputs).toEqual({
      index: path.join(appDir, "index.html"),
      "playground-foo": path.join(appDir, "playground-foo.html"),
      "examples/replay-inspector": path.join(appDir, "examples", "replay-inspector.html"),
    });
  });

  it("throws a clear error when index.html is missing", () => {
    const appDir = createTempAppDir(["preview.html"], ["index.html"]);

    expect(() => resolveAppHtmlInputs(appDir)).toThrow(/index\.html/i);
  });
});
