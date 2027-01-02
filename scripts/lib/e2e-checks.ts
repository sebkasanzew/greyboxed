import { execFile } from "node:child_process";
import { mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { REPOSITORY_URL } from "./framework-pack-manifest.ts";
import { isRecord } from "./json-guards.ts";
import type { PackReport } from "./pack-helpers.ts";
import { findWorkspaceProtocolRefs } from "./packages.ts";

const execFileAsync = promisify(execFile);
const ESC_CHAR = String.fromCharCode(0x1b);

export interface ExecOutcome {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly durationMs: number;
}

function readStringField(obj: object, key: string): string {
  const val = Reflect.get(obj, key);
  return typeof val === "string" ? val : "";
}

function readErrorMessage(error: unknown, stderr: string): string {
  if (stderr.length > 0) return stderr;
  return error instanceof Error ? error.message : "command failed";
}

function toFailureOutcome(error: unknown, durationMs: number): ExecOutcome {
  if (typeof error !== "object" || error === null) throw error;
  const rawCode = Reflect.get(error, "code");
  return {
    exitCode: typeof rawCode === "number" ? rawCode : 1,
    stdout: readStringField(error, "stdout"),
    stderr: readErrorMessage(error, readStringField(error, "stderr")),
    durationMs,
  };
}

export async function execCapture(
  command: string,
  args: readonly string[],
  cwd: string,
): Promise<ExecOutcome> {
  const startedAt = performance.now();
  try {
    const { stdout, stderr } = await execFileAsync(command, [...args], {
      cwd,
      maxBuffer: 32 * 1024 * 1024,
      env: { ...process.env, NO_COLOR: "1" },
    });
    return { exitCode: 0, stdout, stderr, durationMs: Math.round(performance.now() - startedAt) };
  } catch (error) {
    return toFailureOutcome(error, Math.round(performance.now() - startedAt));
  }
}

export function assertCleanJson(
  outcome: ExecOutcome,
  label: string,
  expectedExit: number,
): Record<string, unknown> {
  if (outcome.exitCode !== expectedExit) {
    throw new Error(
      `${label} exited ${String(outcome.exitCode)} (expected ${String(expectedExit)}):\n${outcome.stderr}\n${outcome.stdout}`,
    );
  }
  if (outcome.stdout.includes(`${ESC_CHAR}[`)) {
    throw new Error(`${label} emitted ANSI escape codes in --json mode.`);
  }
  const parsed: unknown = JSON.parse(outcome.stdout);
  if (!isRecord(parsed)) throw new Error(`${label} did not emit a JSON object.`);
  return parsed;
}

const IGNORED_COUNT_DIRS = new Set(["node_modules", "dist", ".agents", ".claude"]);

export async function countFiles(dir: string): Promise<number> {
  const entries = await readdir(dir, { withFileTypes: true });
  const counts = await Promise.all(
    entries.map((entry) => {
      if (IGNORED_COUNT_DIRS.has(entry.name)) return Promise.resolve(0);
      return entry.isDirectory() ? countFiles(path.join(dir, entry.name)) : Promise.resolve(1);
    }),
  );
  return counts.reduce((sum, count) => sum + count, 0);
}

function assertProvenanceFields(manifest: Record<string, unknown>, expectedName: string): void {
  const repo = manifest["repository"];
  const checks: readonly (readonly [string, boolean])[] = [
    ["type: module", manifest["type"] === "module"],
    ["license: MIT", manifest["license"] === "MIT"],
    ["repository.url", isRecord(repo) && repo["url"] === REPOSITORY_URL],
  ];
  const missing = checks.find(([, ok]) => !ok);
  if (missing !== undefined) {
    throw new Error(`${expectedName} failed manifest check: ${missing[0]}`);
  }
}

function assertManifestMetadata(manifest: unknown, expectedName: string): void {
  if (!isRecord(manifest)) throw new Error(`Invalid package.json in ${expectedName}`);
  const wsRefs = findWorkspaceProtocolRefs(manifest);
  if (wsRefs.length > 0) {
    throw new Error(`${expectedName} contains workspace:* refs: ${wsRefs.join(", ")}`);
  }
  assertProvenanceFields(manifest, expectedName);
}

async function runValidator(
  name: string,
  args: readonly string[],
  repoRoot: string,
): Promise<void> {
  const res = await execCapture("pnpm", ["exec", ...args], repoRoot);
  if (res.exitCode !== 0) {
    throw new Error(`${args[0] ?? "validator"} failed for ${name}:\n${res.stdout}\n${res.stderr}`);
  }
}

export async function verifyTarball(
  report: PackReport,
  expectedName: string,
  inspectDir: string,
  repoRoot: string,
): Promise<{ readonly publint: string; readonly attw: string }> {
  const extractDir = path.join(inspectDir, expectedName);
  await mkdir(extractDir, { recursive: true });
  const untar = await execCapture("tar", ["-xzf", report.tarballPath, "-C", extractDir], repoRoot);
  if (untar.exitCode !== 0) throw new Error(`tar extract failed: ${untar.stderr}`);

  const pkgDir = path.join(extractDir, "package");
  const manifest: unknown = JSON.parse(await readFile(path.join(pkgDir, "package.json"), "utf8"));
  assertManifestMetadata(manifest, expectedName);
  await runValidator(expectedName, ["publint", "--strict", pkgDir], repoRoot);

  const excludeArgs =
    expectedName === "sebkas-greyboxed"
      ? [
          "--exclude-entrypoints",
          "./guardrails/rules",
          "./ui/select-control.css",
          "./runtime/touch-controls.css",
          "./workbench/tokens.css",
          "./workbench/workbench.css",
        ]
      : [];
  await runValidator(
    expectedName,
    ["attw", report.tarballPath, "--profile", "esm-only", ...excludeArgs],
    repoRoot,
  );
  return { publint: "pass (--strict)", attw: "pass (esm-only)" };
}

export async function runReplaySmoke(
  appDir: string,
): Promise<{ readonly durationMs: number; readonly hash: string }> {
  const script = [
    'import { DEFAULT_SEED, seed } from "@sebkas/greyboxed/contracts";',
    'import { ReplayRecorder, SimulationWorld, createInputFrame, EMPTY_INTENT, hashSnapshot, runReplay } from "@sebkas/greyboxed/sim";',
    "const world = await SimulationWorld.create({ seed: seed(DEFAULT_SEED) });",
    "const recorder = new ReplayRecorder({ seed: seed(DEFAULT_SEED), levelId: world.level.id, tickRate: world.config.tickRate, physicsRuntime: world.physicsRuntime });",
    "let lastHash = '';",
    "for (let i = 0; i < 60; i += 1) {",
    "  const frame = createInputFrame(world.getSnapshot().tick, EMPTY_INTENT);",
    "  const out = world.step(frame);",
    "  recorder.record(frame);",
    "  if (i === 59) lastHash = hashSnapshot(out.snapshot);",
    "}",
    "const replayed = await runReplay(recorder.build());",
    "const replayedHash = hashSnapshot(replayed);",
    "if (replayedHash !== lastHash) throw new Error(`Replay mismatch: ${replayedHash} !== ${lastHash}`);",
    "process.stdout.write(JSON.stringify({ hash: replayedHash, ticks: 60 }));",
  ].join("\n");
  const res = await execCapture("node", ["--input-type=module", "-e", script], appDir);
  if (res.exitCode !== 0) throw new Error(`Headless replay smoke failed:\n${res.stderr}`);
  const parsed: unknown = JSON.parse(res.stdout);
  if (!isRecord(parsed) || typeof parsed["hash"] !== "string") {
    throw new Error(`Unexpected replay output: ${res.stdout}`);
  }
  return { durationMs: res.durationMs, hash: parsed["hash"] };
}
