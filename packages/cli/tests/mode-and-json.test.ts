import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../src/core/dispatch.ts";
import { detectOutputMode, hasAnsiEscape } from "../src/core/mode.ts";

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

function asRecord(raw: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Expected JSON object");
  }
  return Object.fromEntries(Object.entries(parsed));
}

function readEvents(envelope: Record<string, unknown>): readonly Record<string, unknown>[] {
  const list = envelope["events"];
  if (!Array.isArray(list)) throw new Error("Expected events array");
  return list.filter(
    (item): item is Record<string, unknown> => typeof item === "object" && item !== null,
  );
}

describe("detectOutputMode", () => {
  it("auto-selects json when stdout is not a TTY", () => {
    expect(detectOutputMode({ argv: ["doctor"], env: {}, isTTY: false })).toEqual({
      mode: "json",
      format: "json",
    });
  });

  it("auto-selects json when CI=true or --json is passed", () => {
    expect(detectOutputMode({ argv: ["doctor"], env: { CI: "true" }, isTTY: true })).toEqual({
      mode: "json",
      format: "json",
    });
    expect(detectOutputMode({ argv: ["doctor", "--json"], env: {}, isTTY: true })).toEqual({
      mode: "json",
      format: "json",
    });
  });

  it("selects ndjson when --ndjson is passed", () => {
    expect(detectOutputMode({ argv: ["doctor", "--ndjson"], env: {}, isTTY: true })).toEqual({
      mode: "json",
      format: "ndjson",
    });
  });

  it("selects human TUI for interactive TTY or --human/--tty override", () => {
    expect(detectOutputMode({ argv: ["doctor"], env: {}, isTTY: true })).toEqual({
      mode: "human",
      format: "tui",
    });
    expect(
      detectOutputMode({ argv: ["doctor", "--human"], env: { CI: "true" }, isTTY: false }),
    ).toEqual({
      mode: "human",
      format: "tui",
    });
    expect(detectOutputMode({ argv: ["doctor", "--tty"], env: {}, isTTY: false })).toEqual({
      mode: "human",
      format: "tui",
    });
  });
});

describe("dual-mode zero-ANSI JSON execution", () => {
  it("emits valid zero-ANSI JSON and never loads Ink TUI in --json mode", async () => {
    const stdout = createMemoryStream();
    const stderr = createMemoryStream();
    let tuiLoaded = false;

    const exitCode = await runCli(["build", "--dry-run", "--json"], {
      stdout,
      stderr,
      env: {},
      cwd: process.cwd(),
      isTTY: true,
      loadTuiSink: async () => {
        tuiLoaded = true;
        throw new Error("TUI should not load in JSON mode");
      },
    });

    expect(exitCode).toBe(0);
    expect(tuiLoaded).toBe(false);
    expect(stderr.read()).toBe("");
    const raw = stdout.read();
    expect(hasAnsiEscape(raw)).toBe(false);

    const parsed = asRecord(raw);
    expect(parsed["schemaVersion"]).toBe(1);
    expect(parsed["ok"]).toBe(true);
    expect(parsed["exitCode"]).toBe(0);
    expect(parsed["command"]).toBe("build");
    const events = readEvents(parsed);
    expect(events.some((event) => event["type"] === "step:start")).toBe(true);
    expect(events.some((event) => event["type"] === "step:done")).toBe(true);
    const summary = parsed["summary"];
    expect(
      typeof summary === "object" && summary !== null && Reflect.get(summary, "type") === "summary",
    ).toBe(true);
  });

  it("streams newline-delimited CliEvent records in --ndjson mode", async () => {
    const stdout = createMemoryStream();
    const stderr = createMemoryStream();

    const exitCode = await runCli(["check", "--full", "--dry-run", "--ndjson"], {
      stdout,
      stderr,
      env: {},
      cwd: process.cwd(),
      isTTY: false,
      loadTuiSink: async () => {
        throw new Error("TUI should not load in NDJSON mode");
      },
    });

    expect(exitCode).toBe(0);
    const raw = stdout.read();
    expect(hasAnsiEscape(raw)).toBe(false);
    const lines = raw.trim().split("\n");
    expect(lines.length).toBeGreaterThanOrEqual(3);
    const events = lines.map((line) => asRecord(line));
    expect(events[events.length - 1]?.["type"]).toBe("summary");
  });

  it("returns exit code 2 with structured JSON diagnostic on invalid usage", async () => {
    const stdout = createMemoryStream();
    const stderr = createMemoryStream();

    const exitCode = await runCli(["unknown-cmd", "--json"], {
      stdout,
      stderr,
      env: {},
      cwd: process.cwd(),
      isTTY: false,
    });

    expect(exitCode).toBe(2);
    const raw = stdout.read();
    expect(hasAnsiEscape(raw)).toBe(false);
    const parsed = asRecord(raw);
    expect(parsed["ok"]).toBe(false);
    expect(parsed["exitCode"]).toBe(2);
    const events = readEvents(parsed);
    expect(events.some((e) => e["type"] === "diagnostic" && e["severity"] === "error")).toBe(true);
  });

  it("returns machine-readable command schema on --help --json", async () => {
    const stdout = createMemoryStream();
    const stderr = createMemoryStream();

    const exitCode = await runCli(["--help", "--json"], {
      stdout,
      stderr,
      env: {},
      cwd: process.cwd(),
      isTTY: false,
    });

    expect(exitCode).toBe(0);
    const raw = stdout.read();
    expect(hasAnsiEscape(raw)).toBe(false);
    const parsed = asRecord(raw);
    expect(parsed["ok"]).toBe(true);
    expect(parsed["command"]).toBe("help");
  });

  it("uses detected package manager for thin consumer dry-run commands", async () => {
    const consumerDir = mkdtempSync(path.join(tmpdir(), "greyboxed-consumer-dry-"));
    try {
      writeFileSync(path.join(consumerDir, "greyboxed.config.ts"), "export default {};\n", "utf8");
      writeFileSync(path.join(consumerDir, "package-lock.json"), "{}\n", "utf8");
      const stdout = createMemoryStream();
      const stderr = createMemoryStream();
      const exitCode = await runCli(["check", "--full", "--dry-run", "--json"], {
        stdout,
        stderr,
        env: {},
        cwd: consumerDir,
        isTTY: false,
      });
      expect(exitCode).toBe(0);
      const parsed = asRecord(stdout.read());
      const summary = parsed["summary"];
      const data =
        typeof summary === "object" && summary !== null ? Reflect.get(summary, "data") : undefined;
      expect(data).toEqual({
        dryRun: true,
        command: "npx",
        args: ["greyboxed", "check", "--full"],
      });

      const bunStdout = createMemoryStream();
      const bunCode = await runCli(["build", "--dry-run", "--json"], {
        stdout: bunStdout,
        stderr: createMemoryStream(),
        env: { npm_config_user_agent: "bun/1.2.0" },
        cwd: consumerDir,
        isTTY: false,
      });
      expect(bunCode).toBe(0);
      const bunSummary = asRecord(bunStdout.read())["summary"];
      const bunData =
        typeof bunSummary === "object" && bunSummary !== null
          ? Reflect.get(bunSummary, "data")
          : undefined;
      expect(bunData).toEqual({
        dryRun: true,
        command: "bunx",
        args: ["greyboxed", "build"],
      });
    } finally {
      rmSync(consumerDir, { recursive: true, force: true });
    }
  });
});
