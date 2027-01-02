import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runDoctor } from "../src/commands/doctor.ts";

const tempDirs: string[] = [];

async function makeTempWorkspace(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "greyboxed-ws3-doctor-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function writeHealthyWorkspace(root: string): Promise<void> {
  await mkdir(path.join(root, "packages/sim"), { recursive: true });
  await mkdir(path.join(root, "packages/render-three"), { recursive: true });
  await mkdir(path.join(root, "packages/app/public/assets"), { recursive: true });
  await mkdir(path.join(root, "assets"), { recursive: true });
  await mkdir(path.join(root, "packages/guardrails/rules"), { recursive: true });

  await writeFile(
    path.join(root, "package.json"),
    JSON.stringify({
      name: "healthy-greyboxed",
      type: "module",
      packageManager: "pnpm@12.31.0",
      scripts: {
        dev: "vite",
        build: "vite build",
        "check:fast": "echo fast",
        "check:full": "echo full",
      },
    }),
  );
  await writeFile(path.join(root, "tsconfig.base.json"), JSON.stringify({ compilerOptions: {} }));
  await writeFile(path.join(root, ".oxlintrc.json"), JSON.stringify({}));
  await writeFile(path.join(root, "biome.json"), JSON.stringify({}));
  await writeFile(path.join(root, "fallow.config.ts"), "export default {};\n");
  await writeFile(
    path.join(root, "packages/guardrails/rules/no-explicit-any.yml"),
    "id: no-explicit-any\n",
  );
  await writeFile(path.join(root, "assets/art-bible.json"), JSON.stringify({ version: 1 }));
  await writeFile(
    path.join(root, "packages/app/public/assets/colliders.manifest.json"),
    JSON.stringify({ staticObjects: [] }),
  );
  await writeFile(
    path.join(root, "packages/app/public/assets/props.manifest.json"),
    JSON.stringify({ props: {} }),
  );
  await writeFile(
    path.join(root, "packages/sim/package.json"),
    JSON.stringify({
      name: "@greyboxed/sim",
      dependencies: { "@dimforge/rapier3d-deterministic-compat": "0.21.0" },
    }),
  );
  await writeFile(
    path.join(root, "packages/render-three/package.json"),
    JSON.stringify({
      name: "@greyboxed/render-three",
      dependencies: { three: "0.188.0" },
    }),
  );
}

describe("runDoctor", () => {
  it("passes cleanly on a healthy workspace fixture", async () => {
    const root = await makeTempWorkspace();
    await writeHealthyWorkspace(root);

    const report = await runDoctor({
      cwd: root,
      nodeVersion: "v26.13.1",
      pnpmVersion: "12.31.0",
    });

    expect(report.ok).toBe(true);
    expect(report.checks.every((check) => check.status === "ok")).toBe(true);
  });

  it("reports failures with remediation hints on a broken workspace fixture", async () => {
    const root = await makeTempWorkspace();
    await mkdir(path.join(root, "packages/app"), { recursive: true });
    await writeFile(
      path.join(root, "package.json"),
      JSON.stringify({
        name: "broken-greyboxed",
        type: "commonjs",
        packageManager: "pnpm@12.31.0",
      }),
    );
    await writeFile(
      path.join(root, "packages/app/package.json"),
      JSON.stringify({
        name: "@greyboxed/app",
        dependencies: {
          three: "0.170.0",
          "@dimforge/rapier3d-deterministic-compat": "0.20.0",
        },
      }),
    );

    const report = await runDoctor({
      cwd: root,
      nodeVersion: "v20.11.0",
      pnpmVersion: "9.0.0",
    });

    expect(report.ok).toBe(false);
    const failed = report.checks.filter((check) => check.status === "fail");
    expect(failed.length).toBeGreaterThanOrEqual(4);
    expect(
      failed.every(
        (check) => typeof check.remediation === "string" && check.remediation.length > 0,
      ),
    ).toBe(true);
    expect(failed.some((check) => check.id === "runtime.node")).toBe(true);
    expect(failed.some((check) => check.id === "deps.alignment")).toBe(true);
    expect(failed.some((check) => check.id === "config.guardrails")).toBe(true);
  });
});
