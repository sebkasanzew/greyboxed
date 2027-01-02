import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Writable } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { getSkillsStatus, listSkills } from "../src/commands/skills-sync.ts";
import { runCli } from "../src/core/dispatch.ts";
import { hasAnsiEscape } from "../src/core/mode.ts";
import { createInkSink } from "../src/tui/ink-sink.tsx";

const tempDirs: string[] = [];

async function makeTempDir(prefix = "greyboxed-ws5-cli-"): Promise<string> {
  const dir = await mkdtemp(path.join("/tmp", prefix));
  tempDirs.push(dir);
  return dir;
}

async function writeSkill(root: string, name: string, body: string): Promise<void> {
  const dir = path.join(root, name);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "SKILL.md"), body, "utf8");
}

function createMemoryStream() {
  let buffer = "";
  return {
    write(chunk: string): boolean {
      buffer += chunk;
      return true;
    },
    read(): string {
      return buffer;
    },
  };
}

class MockTtyStream extends Writable {
  public readonly isTTY = true;
  public readonly columns = 100;
  public readonly rows = 30;
  public output = "";

  override _write(
    chunk: Buffer | string,
    _encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ): void {
    this.output += typeof chunk === "string" ? chunk : chunk.toString("utf8");
    callback();
  }
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("skills CLI integration", () => {
  it("supports list, status exit codes, zero-ANSI json/ndjson, and never loads Ink in json mode", async () => {
    const upstream = await makeTempDir("greyboxed-ws5-cli-up-");
    const project = await makeTempDir("greyboxed-ws5-cli-proj-");
    await writeSkill(upstream, "guardrails", "# Guardrails v1\n");

    const preStatus = await getSkillsStatus({
      cwd: project,
      source: upstream,
      noClaudeSymlink: false,
    });
    expect(preStatus.ok).toBe(false);
    expect(existsSync(path.join(project, ".agents/skills"))).toBe(false);

    let tuiLoaded = false;
    const syncOut = createMemoryStream();
    const stderr = createMemoryStream();
    const syncExit = await runCli(
      ["skills", "sync", "--source", upstream, "--cwd", project, "--json"],
      {
        stdout: syncOut,
        stderr,
        env: {},
        cwd: project,
        isTTY: true,
        loadTuiSink: async () => {
          tuiLoaded = true;
          throw new Error("TUI must not load in --json mode");
        },
      },
    );
    expect(syncExit).toBe(0);
    expect(tuiLoaded).toBe(false);
    expect(hasAnsiEscape(syncOut.read())).toBe(false);

    const listed = await listSkills(project);
    expect(listed.skills.map((s) => [s.name, s.kind])).toEqual([["guardrails", "managed"]]);

    const statusOkOut = createMemoryStream();
    const statusOkExit = await runCli(
      ["skills", "status", "--source", upstream, "--cwd", project, "--ndjson"],
      { stdout: statusOkOut, stderr, env: {}, cwd: project, isTTY: false },
    );
    expect(statusOkExit).toBe(0);
    expect(hasAnsiEscape(statusOkOut.read())).toBe(false);

    await writeSkill(upstream, "guardrails", "# Guardrails v2\n");
    const statusDriftOut = createMemoryStream();
    const statusDriftExit = await runCli(
      ["skills", "status", "--source", upstream, "--cwd", project, "--json"],
      { stdout: statusDriftOut, stderr, env: {}, cwd: project, isTTY: false },
    );
    expect(statusDriftExit).toBe(1);
    expect(hasAnsiEscape(statusDriftOut.read())).toBe(false);

    const tty = new MockTtyStream();
    const inkSink = createInkSink({ command: "skills", stdout: tty });
    await runCli(["skills", "status", "--source", upstream, "--cwd", project, "--human"], {
      stdout: tty,
      stderr,
      env: {},
      cwd: project,
      isTTY: true,
      loadTuiSink: async () => inkSink,
    });
    expect(tty.output).toContain("greyboxed skills");
    expect(tty.output).toContain("guardrails");
  });

  it("resolves node_modules/@sebkas/greyboxed/skills and node_modules/@greyboxed/cli/skills automatically", async () => {
    const projectA = await makeTempDir("greyboxed-ws5-nm-a-");
    await writeSkill(
      path.join(projectA, "node_modules/@sebkas/greyboxed/skills"),
      "sim-change",
      "# A\n",
    );
    const outA = createMemoryStream();
    const stderr = createMemoryStream();
    const exitA = await runCli(["skills", "sync", "--cwd", projectA, "--json"], {
      stdout: outA,
      stderr,
      env: {},
      cwd: projectA,
      isTTY: false,
    });
    expect(exitA).toBe(0);
    expect(existsSync(path.join(projectA, ".agents/skills/sim-change/SKILL.md"))).toBe(true);

    const projectB = await makeTempDir("greyboxed-ws5-nm-b-");
    await writeSkill(
      path.join(projectB, "node_modules/@greyboxed/cli/skills"),
      "visual-debug",
      "# B\n",
    );
    const outB = createMemoryStream();
    const exitB = await runCli(["skills", "sync", "--cwd", projectB, "--json"], {
      stdout: outB,
      stderr,
      env: {},
      cwd: projectB,
      isTTY: false,
    });
    expect(exitB).toBe(0);
    expect(existsSync(path.join(projectB, ".agents/skills/visual-debug/SKILL.md"))).toBe(true);
  });

  it("returns exit 1 for missing --source and exit 2 for invalid subcommand or flag", async () => {
    const project = await makeTempDir("greyboxed-ws5-err-");
    const stdout = createMemoryStream();
    const stderr = createMemoryStream();

    const missingSource = await runCli(
      ["skills", "sync", "--source", path.join(project, "nope"), "--cwd", project, "--json"],
      { stdout, stderr, env: {}, cwd: project, isTTY: false },
    );
    expect(missingSource).toBe(1);
    expect(hasAnsiEscape(stdout.read())).toBe(false);

    const badAction = await runCli(["skills", "destroy", "--json"], {
      stdout: createMemoryStream(),
      stderr,
      env: {},
      cwd: project,
      isTTY: false,
    });
    expect(badAction).toBe(2);

    const badFlag = await runCli(["skills", "sync", "--bogus", "--json"], {
      stdout: createMemoryStream(),
      stderr,
      env: {},
      cwd: project,
      isTTY: false,
    });
    expect(badFlag).toBe(2);
  });
});
