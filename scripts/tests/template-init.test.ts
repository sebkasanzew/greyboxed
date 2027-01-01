import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { collectExampleLevels } from "../../packages/app/src/example-levels.ts";
import { resolveAppHtmlInputs } from "../../packages/app/vite.config.ts";
import {
  parseTemplateInitArgs,
  runTemplateInit,
  stripExamplesFromFallowConfig,
} from "../template-init.ts";

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = path.resolve(import.meta.dirname, "../template-init.ts");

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

  it("handles multi-entry lines, trailing comments, ./ prefixes, bare paths, and boundary zones", () => {
    const config = `import { defineConfig } from "fallow/config";

export default defineConfig({
  supportEntry: [
    "fallow.config.ts", "./packages/app/examples/a.ts", "packages/app/src/b.ts",
    "packages/app/examples", // bare dir entry
    'packages/app/examples/c.ts', /* inline block comment */
    // keep comment mentioning "packages/app/examples/ignored.ts"
    "packages/app/src/d.ts", "packages/app/examples/e.ts", "packages/app/examples/f.ts",
  ],
  boundaries: {
    zones: [
      { name: "app", patterns: ["packages/app/src/**"] },
      {
        name: "examples",
        patterns: ["packages/app/examples/**"],
      },
    ],
    rules: [
      { from: "app", allow: ["contracts"] },
      { from: "examples", allow: ["contracts", "app"] },
    ],
  },
});
`;
    const { content, removedLines } = stripExamplesFromFallowConfig(config);
    expect(removedLines.length).toBe(7);
    expect(content).toContain('"fallow.config.ts", "packages/app/src/b.ts"');
    expect(content).toContain('"packages/app/src/d.ts",');
    expect(content).toContain('// keep comment mentioning "packages/app/examples/ignored.ts"');
    expect(content).not.toContain('"./packages/app/examples/a.ts"');
    expect(content).not.toContain('"packages/app/examples"');
    expect(content).not.toContain("'packages/app/examples/c.ts'");
    expect(content).not.toContain('"packages/app/examples/e.ts"');
    expect(content).not.toContain('"packages/app/examples/f.ts"');
    expect(content).not.toContain('name: "examples"');
    expect(content).not.toContain('from: "examples"');
    expect(content).toContain('name: "app"');
  });

  it("throws when a stale non-array packages/app/examples literal remains and deletes nothing", async () => {
    const root = await createFixtureRepo();
    await writeFile(
      path.join(root, "fallow.config.ts"),
      `export default { custom: "packages/app/examples/oops.ts" };\n`,
    );

    await expect(runTemplateInit({ rootDir: root, dryRun: false })).rejects.toThrow(
      /stale packages\/app\/examples/,
    );
    expect(existsSync(path.join(root, "packages/app/examples"))).toBe(true);
  });

  it("throws when --name is passed without root package.json and deletes nothing", async () => {
    const root = await createFixtureRepo();
    await rm(path.join(root, "package.json"));

    await expect(
      runTemplateInit({ rootDir: root, name: "my-game", dryRun: false }),
    ).rejects.toThrow(/package\.json is missing/);
    expect(existsSync(path.join(root, "packages/app/examples"))).toBe(true);
  });

  it("refuses to run outside a greyboxed repo root", async () => {
    const randomDir = await mkdtemp(path.join(tmpdir(), "greyboxed-not-a-repo-"));
    tempDirs.push(randomDir);

    await expect(runTemplateInit({ rootDir: randomDir, dryRun: false })).rejects.toThrow(
      /does not look like a greyboxed repo root/,
    );
  });

  it("refuses destructive CLI execution on non-TTY stdin without --yes or --dry-run", async () => {
    const root = await createFixtureRepo();

    await expect(
      execFileAsync(process.execPath, [SCRIPT_PATH], { cwd: root }),
    ).rejects.toMatchObject({
      stderr: expect.stringMatching(/Refusing destructive cleanup without confirmation/),
    });
    expect(existsSync(path.join(root, "packages/app/examples"))).toBe(true);
  });
});
