import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolveAppHtmlInputs } from "../vite.config";

const tempDirs: string[] = [];

function createTempAppDir(files: readonly string[], dirs: readonly string[] = []): string {
  const dir = mkdtempSync(path.join(tmpdir(), "greyboxed-vite-inputs-"));
  tempDirs.push(dir);
  for (const file of files) {
    writeFileSync(path.join(dir, file), "<!doctype html><html><body></body></html>");
  }
  for (const subdir of dirs) {
    mkdirSync(path.join(dir, subdir));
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
  it("includes index.html and playground-*.html files while excluding preview.html and other entries", () => {
    const appDir = createTempAppDir(
      [
        "index.html",
        "playground-foo.html",
        "playground-bar.html",
        "preview.html",
        "other.html",
        "notes.txt",
      ],
      ["playground-dir.html"],
    );

    const inputs = resolveAppHtmlInputs(appDir);

    expect(inputs).toEqual({
      index: path.join(appDir, "index.html"),
      "playground-bar": path.join(appDir, "playground-bar.html"),
      "playground-foo": path.join(appDir, "playground-foo.html"),
    });
    expect(Object.keys(inputs)).toEqual(["index", "playground-bar", "playground-foo"]);
  });

  it("throws a clear error when index.html is missing", () => {
    const appDir = createTempAppDir(["playground-foo.html", "preview.html"]);

    expect(() => resolveAppHtmlInputs(appDir)).toThrow(/index\.html/i);
  });
});
