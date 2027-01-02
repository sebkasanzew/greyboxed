import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { cleanGitEnv } from "../../src/commands/upgrade-fs.ts";

const execFileAsync = promisify(execFile);

export async function makeTempFixture(tracker: string[]): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "greyboxed-ws6-"));
  tracker.push(dir);
  return dir;
}

export async function cleanupFixtures(tracker: string[]): Promise<void> {
  await Promise.all(tracker.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
}

export async function writeLegacyFixture(root: string, withRawConfig = false): Promise<void> {
  await mkdir(path.join(root, "src"), { recursive: true });
  await mkdir(path.join(root, "replays"), { recursive: true });
  await writeFile(
    path.join(root, "package.json"),
    JSON.stringify({ name: "@demo/courtyard-legacy", version: "0.0.1", type: "module" }, null, 2),
  );
  await writeFile(
    path.join(root, "src/game.ts"),
    [
      `import type { Snapshot } from "@greyboxed/contracts";`,
      `import { createWorld } from '@greyboxed/sim';`,
      `import { createRenderer } from "@greyboxed/render-three";`,
      `export { testContract } from "@greyboxed/contracts/testing";`,
      `export const load = () => import("@greyboxed/sim");`,
      `export type { Snapshot };`,
      `export const boot = () => ({ createWorld, createRenderer });`,
      ``,
    ].join("\n"),
  );
  if (withRawConfig) {
    await writeFile(
      path.join(root, "greyboxed.config.ts"),
      `export default {\n  id: "custom-id",\n  appName: "Custom App",\n  tickRate: 60,\n};\n`,
    );
  }
  await writeFile(
    path.join(root, "replays/golden.replay.json"),
    JSON.stringify(
      {
        header: {
          seed: 42,
          levelId: "courtyard",
          tickRate: 60,
          physicsRuntime: { id: "rapier3d-deterministic", version: "0.19.0" },
        },
        frames: [],
      },
      null,
      2,
    ),
  );
}

export async function initDirtyGitRepo(root: string, dirtyFile = "dirty.txt"): Promise<void> {
  const env = cleanGitEnv();
  await execFileAsync("git", ["init"], { cwd: root, env });
  await execFileAsync("git", ["config", "user.email", "test@greyboxed.dev"], { cwd: root, env });
  await execFileAsync("git", ["config", "user.name", "Test User"], { cwd: root, env });
  await execFileAsync("git", ["add", "."], { cwd: root, env });
  await execFileAsync("git", ["commit", "-m", "chore: initial fixture"], { cwd: root, env });
  await writeFile(path.join(root, dirtyFile), "dirty change\n");
}
