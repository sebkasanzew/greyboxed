import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseCliArgs, parseCreateArgs } from "../src/core/parser.ts";

describe("parseCliArgs", () => {
  it("parses help flag with json mode", () => {
    const result = parseCliArgs(["--help", "--json"]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.invocation.kind).toBe("help");
  });

  it("parses version flag", () => {
    const result = parseCliArgs(["--version"]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.invocation.kind).toBe("version");
  });

  it("parses dev and build with dry-run", () => {
    const dev = parseCliArgs(["dev", "--dry-run"]);
    expect(dev.ok).toBe(true);
    if (!dev.ok) return;
    expect(dev.invocation).toMatchObject({ kind: "dev", dryRun: true });

    const build = parseCliArgs(["build", "--dry-run", "--json"]);
    expect(build.ok).toBe(true);
    if (!build.ok) return;
    expect(build.invocation).toMatchObject({ kind: "build", dryRun: true });
  });

  it("parses check mode flags defaulting to fast", () => {
    const defaultCheck = parseCliArgs(["check"]);
    expect(defaultCheck.ok).toBe(true);
    if (!defaultCheck.ok) return;
    expect(defaultCheck.invocation).toMatchObject({ kind: "check", profile: "fast" });

    const full = parseCliArgs(["check", "--full"]);
    expect(full.ok).toBe(true);
    if (!full.ok) return;
    expect(full.invocation).toMatchObject({ kind: "check", profile: "full" });

    const deep = parseCliArgs(["check", "--deep"]);
    expect(deep.ok).toBe(true);
    if (!deep.ok) return;
    expect(deep.invocation).toMatchObject({ kind: "check", profile: "deep" });
  });

  it("rejects conflicting check profile flags", () => {
    const result = parseCliArgs(["check", "--fast", "--full"]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.exitCode).toBe(2);
  });

  it("parses assets and levels subcommands", () => {
    const assets = parseCliArgs(["assets", "validate", "--dry-run"]);
    expect(assets.ok).toBe(true);
    if (!assets.ok) return;
    expect(assets.invocation).toMatchObject({
      kind: "assets",
      action: "validate",
      dryRun: true,
    });

    const levels = parseCliArgs(["levels", "compile", "--dry-run"]);
    expect(levels.ok).toBe(true);
    if (!levels.ok) return;
    expect(levels.invocation).toMatchObject({
      kind: "levels",
      action: "compile",
      dryRun: true,
    });
  });

  it("parses doctor with optional cwd", () => {
    const result = parseCliArgs(["doctor", "--cwd", "/tmp/sample", "--json"]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.invocation).toMatchObject({ kind: "doctor", cwd: "/tmp/sample" });
  });

  it("returns exit code 2 for unknown command, missing action, and unknown flag", () => {
    const unknownCmd = parseCliArgs(["bogus"]);
    expect(unknownCmd.ok).toBe(false);
    if (!unknownCmd.ok) expect(unknownCmd.exitCode).toBe(2);

    const missingAction = parseCliArgs(["assets"]);
    expect(missingAction.ok).toBe(false);
    if (!missingAction.ok) expect(missingAction.exitCode).toBe(2);

    const badAction = parseCliArgs(["levels", "destroy"]);
    expect(badAction.ok).toBe(false);
    if (!badAction.ok) expect(badAction.exitCode).toBe(2);

    const unknownFlag = parseCliArgs(["doctor", "--nope"]);
    expect(unknownFlag.ok).toBe(false);
    if (!unknownFlag.ok) expect(unknownFlag.exitCode).toBe(2);
  });

  it("routes greyboxed create <app-name> to create command", () => {
    const result = parseCliArgs(["create", "my-game", "--with-examples", "--yes"]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.invocation).toMatchObject({
      kind: "create",
      appName: "my-game",
      withExamples: true,
      yes: true,
    });
  });
});

describe("parseCreateArgs", () => {
  it("parses create-greyboxed flags and rejects invalid package names", () => {
    const ok = parseCreateArgs(["space-sim", "--dir", "/tmp/out", "--yes", "--json"]);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.invocation).toMatchObject({
        kind: "create",
        appName: "space-sim",
        dir: "/tmp/out",
        yes: true,
        withExamples: false,
      });
    }

    const badName = parseCreateArgs(["INVALID NAME"]);
    expect(badName.ok).toBe(false);
    if (!badName.ok) expect(badName.exitCode).toBe(2);

    const missingName = parseCreateArgs(["--yes"]);
    expect(missingName.ok).toBe(false);
    if (!missingName.ok) expect(missingName.exitCode).toBe(2);
  });
});

describe("CLI bin aliases", () => {
  it("declares gb as an alias for greyboxed in packages/cli/package.json", () => {
    const pkgPath = path.resolve(import.meta.dirname, "../package.json");
    const parsed: unknown = JSON.parse(readFileSync(pkgPath, "utf8"));
    expect(typeof parsed === "object" && parsed !== null).toBe(true);
    const bin: unknown =
      typeof parsed === "object" && parsed !== null ? Reflect.get(parsed, "bin") : undefined;
    expect(bin).toEqual({
      greyboxed: "./dist/bin/greyboxed.js",
      gb: "./dist/bin/greyboxed.js",
      "create-greyboxed": "./dist/bin/create-greyboxed.js",
    });
  });
});
