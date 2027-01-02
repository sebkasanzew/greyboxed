import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runUpgrade } from "../src/commands/upgrade.ts";
import { createUnifiedDiff } from "../src/commands/upgrade-diff.ts";
import {
  buildDefaultConfig,
  inferConfigIdentity,
  rewriteUmbrellaImports,
  transformLegacyConfig,
} from "../src/commands/upgrade-transforms.ts";
import {
  cleanupFixtures,
  initDirtyGitRepo,
  makeTempFixture,
  writeLegacyFixture,
} from "./helpers/upgrade-fixture.ts";

const tempDirs: string[] = [];

afterEach(async () => {
  await cleanupFixtures(tempDirs);
});

describe("createUnifiedDiff", () => {
  it("returns empty diff when before and after match", () => {
    const result = createUnifiedDiff("src/main.ts", "const a = 1;\n", "const a = 1;\n");
    expect(result.hasChanges).toBe(false);
    expect(result.diff).toBe("");
  });

  it("emits unified diff hunk with context lines and /dev/null header for new files", () => {
    const before = `${["a", "b", "c", "d", "e", "f", "g", "h", "i"].join("\n")}\n`;
    const after = `${["a", "b", "c", "d", "E", "f", "g", "h", "i"].join("\n")}\n`;
    const mod = createUnifiedDiff("src/game.ts", before, after, 2);
    expect(mod.hunkCount).toBe(1);
    expect(mod.diff).toContain("@@ -3,5 +3,5 @@");
    expect(mod.diff).toContain("-e");
    expect(mod.diff).toContain("+E");

    const created = createUnifiedDiff("greyboxed.config.ts", "", "line1\nline2\n");
    expect(created.diff).toContain("--- /dev/null");
    expect(created.diff).toContain("@@ -0,0 +1,2 @@");
    expect(created.additions).toBe(2);
  });
});

describe("rewriteUmbrellaImports", () => {
  it("rewrites import/export/dynamic specifiers and ignores comments/strings/unrelated pkgs", () => {
    const input = [
      `// import { fake } from "@greyboxed/sim";`,
      `/* export * from '@greyboxed/contracts'; */`,
      `import type { Snapshot } from '@greyboxed/contracts';`,
      `import {\n  createWorld,\n  stepWorld,\n} from "@greyboxed/sim";`,
      `import "@greyboxed/render-three";`,
      `export { runContractSuite } from '@greyboxed/contracts/testing';`,
      `export type { Level } from "@greyboxed/contracts";`,
      `export * from "@greyboxed/sim";`,
      `const mod = await import("@greyboxed/render-three");`,
      `const other = await import('@greyboxed/contracts/testing');`,
      `const note = "do not touch @greyboxed/sim strings";`,
      `import { foo } from "@greyboxed/cli";`,
      `import { bar } from "@greyboxed/contracts-extra";`,
      `import { baz } from "@other/sim";`,
      `const x = obj.from("@greyboxed/sim");`,
    ].join("\n");

    const output = rewriteUmbrellaImports(input);
    expect(output).toContain(`// import { fake } from "@greyboxed/sim";`);
    expect(output).toContain(`/* export * from '@greyboxed/contracts'; */`);
    expect(output).toContain(`import type { Snapshot } from '@sebkas/greyboxed/contracts';`);
    expect(output).toContain(`} from "@sebkas/greyboxed/sim";`);
    expect(output).toContain(`import "@sebkas/greyboxed/render-three";`);
    expect(output).toContain(`export { runContractSuite } from '@sebkas/greyboxed/testing';`);
    expect(output).toContain(`export type { Level } from "@sebkas/greyboxed/contracts";`);
    expect(output).toContain(`const mod = await import("@sebkas/greyboxed/render-three");`);
    expect(output).toContain(`const other = await import('@sebkas/greyboxed/testing');`);
    expect(output).toContain(`const note = "do not touch @greyboxed/sim strings";`);
    expect(output).toContain(`import { foo } from "@greyboxed/cli";`);
    expect(output).toContain(`import { bar } from "@greyboxed/contracts-extra";`);
    expect(output).toContain(`const x = obj.from("@greyboxed/sim");`);
    expect(rewriteUmbrellaImports(output)).toBe(output);
  });
});

describe("legacy config transforms", () => {
  it("infers slug id, wraps raw export default object, and stays idempotent", () => {
    const id = inferConfigIdentity({ name: "@acme/Space Arena!" }, "/tmp/fallback");
    expect(id).toEqual({ id: "space-arena", appName: "@acme/Space Arena!" });
    expect(buildDefaultConfig(id)).toContain(`import { defineConfig } from "@sebkas/greyboxed";`);

    const raw = `// cfg\nexport default {\n  id: "courtyard",\n  physics: { tickRate: 60 },\n};\n`;
    const wrapped = transformLegacyConfig(raw);
    expect(wrapped).toContain(`export default defineConfig({`);
    expect(wrapped).toContain(`physics: { tickRate: 60 },`);
    expect(transformLegacyConfig(wrapped ?? "")).toBeNull();
  });
});

describe("runUpgrade", () => {
  it("previews all 3 migrations without writing to disk", async () => {
    const root = await makeTempFixture(tempDirs);
    await writeLegacyFixture(root);
    const originalGame = await readFile(path.join(root, "src/game.ts"), "utf8");
    const originalReplay = await readFile(path.join(root, "replays/golden.replay.json"), "utf8");

    const report = await runUpgrade({ cwd: root, apply: false });
    expect(report.ok).toBe(true);
    expect(report.dryRun).toBe(true);
    expect(report.appliedCount).toBe(0);
    expect(report.manualRequiredCount).toBe(1);
    expect(report.migrations.map((m) => m.status)).toEqual([
      "applicable",
      "applicable",
      "manual-required",
    ]);
    expect(report.fileChanges[1]?.diff).toContain("+++ b/greyboxed.config.ts");
    expect(await readFile(path.join(root, "src/game.ts"), "utf8")).toBe(originalGame);
    expect(existsSync(path.join(root, "greyboxed.config.ts"))).toBe(false);
    expect(await readFile(path.join(root, "replays/golden.replay.json"), "utf8")).toBe(
      originalReplay,
    );
  });

  it("applies edits idempotently, respects --only/window, and guards dirty git repos", async () => {
    const root = await makeTempFixture(tempDirs);
    await writeLegacyFixture(root, true);
    const originalReplay = await readFile(path.join(root, "replays/golden.replay.json"), "utf8");

    const only = await runUpgrade({
      cwd: root,
      apply: false,
      only: "template-to-umbrella-imports",
    });
    expect(only.migrations).toHaveLength(1);
    const windowed = await runUpgrade({
      cwd: root,
      apply: false,
      fromVersion: "0.1.0",
      toVersion: "0.2.0",
    });
    expect(windowed.migrations.map((m) => m.id)).toEqual(["rapier-runtime-replay-audit"]);

    const first = await runUpgrade({ cwd: root, apply: true });
    expect(first.appliedCount).toBe(2);
    expect(await readFile(path.join(root, "replays/golden.replay.json"), "utf8")).toBe(
      originalReplay,
    );
    expect(await readFile(path.join(root, "greyboxed.config.ts"), "utf8")).toContain(
      "defineConfig(",
    );

    const second = await runUpgrade({ cwd: root, apply: true });
    expect(second.appliedCount).toBe(0);
    expect(second.fileChanges).toHaveLength(0);

    const dirtyRoot = await makeTempFixture(tempDirs);
    await writeLegacyFixture(dirtyRoot);
    await initDirtyGitRepo(dirtyRoot);
    const blocked = await runUpgrade({ cwd: dirtyRoot, apply: true });
    expect(blocked.ok).toBe(false);
    expect(blocked.blockedReason).toBe("dirty-worktree");
    expect(existsSync(path.join(dirtyRoot, "greyboxed.config.ts"))).toBe(false);

    const allowed = await runUpgrade({ cwd: dirtyRoot, apply: true, allowDirty: true });
    expect(allowed.ok).toBe(true);
    expect(allowed.appliedCount).toBe(2);
  });
});
