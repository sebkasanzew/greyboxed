import { existsSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { scaffoldApp } from "../src/commands/scaffold.ts";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "greyboxed-ws3-scaffold-"));
  tempDirs.push(dir);
  return dir;
}

async function listRelativeFiles(root: string, prefix = ""): Promise<string[]> {
  const entries = await readdir(root, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const full = path.join(root, entry.name);
      return entry.isDirectory() ? listRelativeFiles(full, rel) : [rel];
    }),
  );
  return nested.flat().toSorted();
}

function parseObject(raw: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Expected JSON object");
  }
  return Object.fromEntries(Object.entries(parsed));
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("scaffoldApp", () => {
  it("creates a minimal thin consumer app with 10 files for pnpm targeting @sebkas/greyboxed@0.1.0", async () => {
    const base = await makeTempDir();
    const targetDir = path.join(base, "orbit-runner");

    const result = await scaffoldApp({
      appName: "orbit-runner",
      targetDir,
      pm: "pnpm",
      withExamples: false,
      dryRun: false,
    });

    const files = await listRelativeFiles(targetDir);
    expect(files.length).toBe(10);
    expect(result.writtenCount).toBe(files.length);
    expect(files).toContain("package.json");
    expect(files).toContain("pnpm-workspace.yaml");
    expect(files).toContain("greyboxed.config.ts");
    expect(files).toContain("tsconfig.json");
    expect(files).toContain("biome.json");
    expect(files).toContain(".gitignore");
    expect(files).toContain("AGENTS.md");
    expect(files).toContain("index.html");
    expect(files).toContain("src/main.ts");
    expect(files).toContain("src/sim/rules.ts");

    const pkg = parseObject(await readFile(path.join(targetDir, "package.json"), "utf8"));
    expect(pkg["name"]).toBe("orbit-runner");
    expect(pkg["type"]).toBe("module");
    const deps = parseObject(JSON.stringify(pkg["dependencies"]));
    expect(deps["@sebkas/greyboxed"]).toBe("0.1.0");
    expect(deps["three"]).toBe("0.188.0");
    expect(deps["zod"]).toBe("4.6.7");
  });

  it("omits pnpm-workspace.yaml (9 files) for npm and bun", async () => {
    const base = await makeTempDir();
    const npmDir = path.join(base, "npm-app");
    const bunDir = path.join(base, "bun-app");
    await scaffoldApp({
      appName: "npm-app",
      targetDir: npmDir,
      pm: "npm",
      withExamples: false,
      dryRun: false,
    });
    await scaffoldApp({
      appName: "bun-app",
      targetDir: bunDir,
      pm: "bun",
      withExamples: false,
      dryRun: false,
    });

    const npmFiles = await listRelativeFiles(npmDir);
    const bunFiles = await listRelativeFiles(bunDir);
    expect(npmFiles.length).toBe(9);
    expect(bunFiles.length).toBe(9);
    expect(npmFiles).not.toContain("pnpm-workspace.yaml");
    expect(bunFiles).not.toContain("pnpm-workspace.yaml");
  });

  it("adds starter examples when --with-examples is enabled", async () => {
    const base = await makeTempDir();
    const targetDir = path.join(base, "arena-demo");

    const result = await scaffoldApp({
      appName: "arena-demo",
      targetDir,
      withExamples: true,
      dryRun: false,
    });

    const files = await listRelativeFiles(targetDir);
    expect(files.length).toBeGreaterThanOrEqual(10);
    expect(files).toContain("src/examples/courtyard.ts");
    expect(files).toContain("src/examples/hud.ts");
    expect(result.writtenCount).toBe(files.length);
  });

  it("writes nothing when dryRun is true", async () => {
    const base = await makeTempDir();
    const targetDir = path.join(base, "dry-app");

    const result = await scaffoldApp({
      appName: "dry-app",
      targetDir,
      withExamples: false,
      dryRun: true,
    });

    expect(result.dryRun).toBe(true);
    expect(result.writtenCount).toBe(0);
    expect(existsSync(targetDir)).toBe(false);
  });

  it("escapes HTML entities in index.html title", async () => {
    const base = await makeTempDir();
    const targetDir = path.join(base, "escaped-app");

    await scaffoldApp({
      appName: `<script>alert("x'&")</script>`,
      targetDir,
      pm: "npm",
      withExamples: false,
      dryRun: false,
    });

    const html = await readFile(path.join(targetDir, "index.html"), "utf8");
    expect(html).toContain(
      "<title>&lt;script&gt;alert(&quot;x&#39;&amp;&quot;)&lt;/script&gt;</title>",
    );
  });
});
