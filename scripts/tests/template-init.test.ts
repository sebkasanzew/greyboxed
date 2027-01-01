import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { collectExampleLevels } from "../../packages/app/src/example-levels.ts";
import { resolveAppHtmlInputs } from "../../packages/app/vite.config.ts";
import {
  parseTemplateInitArgs,
  runTemplateInit,
  stripExamplesFromFallowConfig,
} from "../template-init.ts";

const tempDirs: string[] = [];

const SAMPLE_FALLOW_CONFIG = `import { defineConfig } from "fallow/config";

export default defineConfig({
  supportEntry: [
    "fallow.config.ts",
    "packages/app/src/preview-main.ts",
    "packages/app/examples/ui-sdk-main.ts",
    "packages/app/examples/camera-raycast-main.ts",
    "packages/app/examples/editor-main.ts",
    "packages/app/examples/levels/courtyard.ts",
    "packages/app/src/dev-workbench/workbench.css",
  ],
});
`;

async function createFixtureRepo(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), "greyboxed-template-init-"));
  tempDirs.push(root);

  await mkdir(path.join(root, "packages/app/examples/levels"), { recursive: true });
  await mkdir(path.join(root, "packages/app/e2e"), { recursive: true });
  await mkdir(path.join(root, "packages/app/src"), { recursive: true });

  await writeFile(path.join(root, "packages/app/index.html"), "<!doctype html><html></html>\n");
  await writeFile(
    path.join(root, "packages/app/examples/index.html"),
    "<!doctype html><html></html>\n",
  );
  await writeFile(path.join(root, "packages/app/examples/levels/courtyard.ts"), "export {};\n");
  await writeFile(path.join(root, "packages/app/e2e/playground-editor.spec.ts"), "export {};\n");
  await writeFile(path.join(root, "packages/app/e2e/playground-ui-sdk.spec.ts"), "export {};\n");
  await writeFile(path.join(root, "packages/app/e2e/smoke.spec.ts"), "export {};\n");
  await writeFile(path.join(root, "packages/app/e2e/dev-workbench.spec.ts"), "export {};\n");
  await writeFile(path.join(root, "fallow.config.ts"), SAMPLE_FALLOW_CONFIG);
  await writeFile(
    path.join(root, "package.json"),
    `${JSON.stringify({ name: "greyboxed", private: true }, null, 2)}\n`,
  );

  return root;
}

async function readPackageJson(root: string): Promise<unknown> {
  return JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("template-init CLI", () => {
  it("parses valid flags and rejects invalid names or unknown arguments", () => {
    expect(parseTemplateInitArgs(["--name", "my-game", "--dry-run", "--yes"])).toEqual({
      name: "my-game",
      dryRun: true,
      yes: true,
    });
    expect(parseTemplateInitArgs(["--name", "@acme/space-sim"])).toEqual({
      name: "@acme/space-sim",
      dryRun: false,
      yes: false,
    });
    expect(() => parseTemplateInitArgs(["--name"])).toThrow(/Missing value/);
    expect(() => parseTemplateInitArgs(["--name", "Bad Name!"])).toThrow(/Invalid package name/);
    expect(() => parseTemplateInitArgs(["--unknown"])).toThrow(/Unexpected argument/);
  });

  it("supports --dry-run without modifying any files", async () => {
    const root = await createFixtureRepo();

    const report = await runTemplateInit({ rootDir: root, name: "my-game", dryRun: true });

    expect(report.dryRun).toBe(true);
    expect(report.removedPaths).toEqual([
      "packages/app/examples",
      "packages/app/e2e/playground-editor.spec.ts",
      "packages/app/e2e/playground-ui-sdk.spec.ts",
    ]);
    expect(report.removedFallowEntries).toHaveLength(4);
    expect(report.updatedPackageName).toBe("my-game");

    expect(existsSync(path.join(root, "packages/app/examples"))).toBe(true);
    expect(existsSync(path.join(root, "packages/app/e2e/playground-editor.spec.ts"))).toBe(true);
    expect(await readFile(path.join(root, "fallow.config.ts"), "utf8")).toBe(SAMPLE_FALLOW_CONFIG);
    expect(await readPackageJson(root)).toEqual({ name: "greyboxed", private: true });
  });

  it("removes examples, playground specs, fallow entries, renames package.json, and stays idempotent", async () => {
    const root = await createFixtureRepo();

    const report = await runTemplateInit({ rootDir: root, name: "my-game", dryRun: false });

    expect(report.removedPaths).toEqual([
      "packages/app/examples",
      "packages/app/e2e/playground-editor.spec.ts",
      "packages/app/e2e/playground-ui-sdk.spec.ts",
    ]);
    expect(existsSync(path.join(root, "packages/app/examples"))).toBe(false);
    expect(existsSync(path.join(root, "packages/app/e2e/playground-editor.spec.ts"))).toBe(false);
    expect(existsSync(path.join(root, "packages/app/e2e/playground-ui-sdk.spec.ts"))).toBe(false);
    expect(existsSync(path.join(root, "packages/app/e2e/smoke.spec.ts"))).toBe(true);
    expect(existsSync(path.join(root, "packages/app/e2e/dev-workbench.spec.ts"))).toBe(true);

    const updatedFallow = await readFile(path.join(root, "fallow.config.ts"), "utf8");
    expect(updatedFallow).not.toContain("packages/app/examples/");
    expect(updatedFallow).toContain('"packages/app/src/preview-main.ts",');
    expect(updatedFallow).toContain('"packages/app/src/dev-workbench/workbench.css",');

    expect(await readPackageJson(root)).toEqual({ name: "my-game", private: true });

    // Post-init core helpers continue working cleanly without examples/
    const appDir = path.join(root, "packages/app");
    expect(resolveAppHtmlInputs(appDir)).toEqual({
      index: path.join(appDir, "index.html"),
    });
    expect(collectExampleLevels({})).toEqual([]);

    const secondRun = await runTemplateInit({ rootDir: root, name: "my-game", dryRun: false });
    expect(secondRun.removedPaths).toEqual([]);
    expect(secondRun.removedFallowEntries).toEqual([]);
    expect(secondRun.updatedPackageName).toBeNull();
  });

  it("preserves exact formatting and trailing newline when stripping fallow entries", () => {
    const { content, removedLines } = stripExamplesFromFallowConfig(SAMPLE_FALLOW_CONFIG);
    expect(removedLines).toHaveLength(4);
    expect(content).toBe(`import { defineConfig } from "fallow/config";

export default defineConfig({
  supportEntry: [
    "fallow.config.ts",
    "packages/app/src/preview-main.ts",
    "packages/app/src/dev-workbench/workbench.css",
  ],
});
`);
  });
});
