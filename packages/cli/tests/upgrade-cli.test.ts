import { existsSync } from "node:fs";
import path from "node:path";
import { Writable } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { runCli } from "../src/core/dispatch.ts";
import { hasAnsiEscape } from "../src/core/mode.ts";
import { createInkSink } from "../src/tui/ink-sink.tsx";
import {
  cleanupFixtures,
  initDirtyGitRepo,
  makeTempFixture,
  writeLegacyFixture,
} from "./helpers/upgrade-fixture.ts";

class CaptureTtyStream extends Writable {
  public readonly isTTY = true;
  public readonly columns = 100;
  public readonly rows = 40;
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

function createBuffer() {
  let text = "";
  return {
    write(chunk: string): boolean {
      text += chunk;
      return true;
    },
    read(): string {
      return text;
    },
  };
}

const tempDirs: string[] = [];

afterEach(async () => {
  await cleanupFixtures(tempDirs);
});

describe("greyboxed upgrade CLI integration", () => {
  it("emits zero-ANSI JSON preview with unified diffs and skips Ink load", async () => {
    const root = await makeTempFixture(tempDirs);
    await writeLegacyFixture(root);
    const stdout = createBuffer();
    let tuiLoaded = false;

    const exitCode = await runCli(["upgrade", "--cwd", root, "--json"], {
      stdout,
      stderr: createBuffer(),
      env: {},
      cwd: root,
      isTTY: true,
      loadTuiSink: async () => {
        tuiLoaded = true;
        throw new Error("TUI must not load in --json mode");
      },
    });

    expect(exitCode).toBe(0);
    expect(tuiLoaded).toBe(false);
    const raw = stdout.read();
    expect(hasAnsiEscape(raw)).toBe(false);
    expect(raw).toContain("template-to-umbrella-imports");
    expect(raw).toContain("+++ b/greyboxed.config.ts");
    expect(existsSync(path.join(root, "greyboxed.config.ts"))).toBe(false);
  });

  it("streams zero-ANSI NDJSON events", async () => {
    const root = await makeTempFixture(tempDirs);
    await writeLegacyFixture(root);
    const stdout = createBuffer();

    const exitCode = await runCli(["upgrade", "--cwd", root, "--ndjson"], {
      stdout,
      stderr: createBuffer(),
      env: {},
      cwd: root,
      isTTY: false,
    });

    expect(exitCode).toBe(0);
    expect(hasAnsiEscape(stdout.read())).toBe(false);
    const lines = stdout.read().trim().split("\n");
    expect(lines.at(-1)).toContain('"type":"summary"');
  });

  it("exits 2 for unknown --only or conflicting --apply --dry-run", async () => {
    const root = await makeTempFixture(tempDirs);
    const out = createBuffer();
    const unknownOnly = await runCli(["upgrade", "--cwd", root, "--only", "nope", "--json"], {
      stdout: out,
      stderr: createBuffer(),
      env: {},
      cwd: root,
      isTTY: false,
    });
    expect(unknownOnly).toBe(2);
    expect(out.read()).toContain("template-to-umbrella-imports");

    const conflict = await runCli(["upgrade", "--apply", "--dry-run", "--json"], {
      stdout: createBuffer(),
      stderr: createBuffer(),
      env: {},
      cwd: root,
      isTTY: false,
    });
    expect(conflict).toBe(2);
  });

  it("exits 1 when --apply hits a dirty git tree", async () => {
    const root = await makeTempFixture(tempDirs);
    await writeLegacyFixture(root);
    await initDirtyGitRepo(root);
    const stdout = createBuffer();

    const exitCode = await runCli(["upgrade", "--cwd", root, "--apply", "--json"], {
      stdout,
      stderr: createBuffer(),
      env: {},
      cwd: root,
      isTTY: false,
    });

    expect(exitCode).toBe(1);
    expect(hasAnsiEscape(stdout.read())).toBe(false);
    expect(stdout.read()).toContain("--allow-dirty");
  });

  it("renders upgrade dashboard in --human Ink TTY mode", async () => {
    const root = await makeTempFixture(tempDirs);
    await writeLegacyFixture(root);
    const tty = new CaptureTtyStream();

    const exitCode = await runCli(["upgrade", "--cwd", root, "--human"], {
      stdout: tty,
      stderr: createBuffer(),
      env: {},
      cwd: root,
      isTTY: true,
      loadTuiSink: async (input) => createInkSink(input),
    });

    expect(exitCode).toBe(0);
    expect(tty.output).toContain("greyboxed upgrade");
    expect(tty.output).toContain("template-to-umbrella-imports");
    expect(tty.output).toContain("rapier-runtime-replay-audit");
  });
});
