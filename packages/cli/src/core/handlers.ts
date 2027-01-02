import path from "node:path";
import { runDoctor } from "../commands/doctor.ts";
import { detectPackageManager } from "../commands/package-manager.ts";
import { scaffoldApp } from "../commands/scaffold.ts";
import {
  type CliEventSink,
  EXIT_FAILURE,
  EXIT_OK,
  type ExitCode,
  type SummaryCounts,
} from "./events.ts";
import {
  CLI_VERSION,
  type CliInvocation,
  CREATE_USAGE,
  HELP_COMMANDS,
  MAIN_USAGE,
} from "./parser.ts";
import type { CommandRunner } from "./runner.ts";
import { spawnCommandRunner } from "./runner.ts";

export interface HandlerContext {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly runCommand?: CommandRunner;
  readonly nodeVersion?: string;
  readonly pnpmVersion?: string | null;
}

const increment = (
  counts: { ok: number; warn: number; fail: number; skip: number },
  status: keyof SummaryCounts,
): void => {
  counts[status] += 1;
};

async function detectPnpmVersion(
  runner: CommandRunner,
  cwd: string,
  env: Readonly<Record<string, string | undefined>>,
): Promise<string | null> {
  const res = await runner({ command: "pnpm", args: ["--version"], cwd, env });
  const text = res.stdout.trim();
  return res.exitCode === 0 && text.length > 0 ? text : null;
}

export function handleHelp(sink: CliEventSink, commandName: string, startedAt: number): ExitCode {
  const usage = commandName === "create" ? CREATE_USAGE : MAIN_USAGE;
  sink.emit({
    type: "diagnostic",
    severity: "info",
    code: "cli.help",
    message: usage,
    timestampMs: Date.now(),
  });
  sink.emit({
    type: "summary",
    command: "help",
    ok: true,
    exitCode: EXIT_OK,
    durationMs: Date.now() - startedAt,
    counts: { ok: 1, warn: 0, fail: 0, skip: 0 },
    data: { version: CLI_VERSION, commands: HELP_COMMANDS, usage },
    timestampMs: Date.now(),
  });
  return EXIT_OK;
}

export function handleVersion(sink: CliEventSink, startedAt: number): ExitCode {
  sink.emit({
    type: "diagnostic",
    severity: "info",
    code: "cli.version",
    message: CLI_VERSION,
    timestampMs: Date.now(),
  });
  sink.emit({
    type: "summary",
    command: "version",
    ok: true,
    exitCode: EXIT_OK,
    durationMs: Date.now() - startedAt,
    counts: { ok: 1, warn: 0, fail: 0, skip: 0 },
    data: { version: CLI_VERSION },
    timestampMs: Date.now(),
  });
  return EXIT_OK;
}

export async function handleDoctor(
  sink: CliEventSink,
  invocation: Extract<CliInvocation, { kind: "doctor" }>,
  ctx: HandlerContext,
  startedAt: number,
): Promise<ExitCode> {
  const cwd = invocation.cwd ? path.resolve(ctx.cwd, invocation.cwd) : ctx.cwd;
  const packageManager = detectPackageManager(ctx.env, cwd);
  const runner = ctx.runCommand ?? spawnCommandRunner;
  const pnpmVersion =
    ctx.pnpmVersion !== undefined
      ? ctx.pnpmVersion
      : packageManager === "pnpm"
        ? await detectPnpmVersion(runner, cwd, ctx.env)
        : null;
  const report = await runDoctor({
    cwd,
    nodeVersion: ctx.nodeVersion ?? process.version,
    pnpmVersion,
    packageManager,
  });
  const counts = { ok: 0, warn: 0, fail: 0, skip: 0 };
  for (const check of report.checks) {
    sink.emit({ type: "step:start", id: check.id, label: check.label, timestampMs: Date.now() });
    const base = {
      type: "step:done" as const,
      id: check.id,
      status: check.status,
      durationMs: 0,
      detail: check.detail,
      timestampMs: Date.now(),
    };
    sink.emit(check.remediation ? { ...base, remediation: check.remediation } : base);
    increment(counts, check.status);
  }
  const exitCode: ExitCode = report.ok ? EXIT_OK : EXIT_FAILURE;
  sink.emit({
    type: "summary",
    command: "doctor",
    ok: report.ok,
    exitCode,
    durationMs: Date.now() - startedAt,
    counts,
    data: { cwd },
    timestampMs: Date.now(),
  });
  return exitCode;
}

export async function handleCreate(
  sink: CliEventSink,
  invocation: Extract<CliInvocation, { kind: "create" }>,
  ctx: HandlerContext,
  startedAt: number,
): Promise<ExitCode> {
  const targetDir = path.resolve(ctx.cwd, invocation.dir ?? invocation.appName);
  const pm = detectPackageManager(ctx.env, undefined, invocation.pm);
  sink.emit({
    type: "step:start",
    id: "scaffold.app",
    label: `Scaffold ${invocation.appName}`,
    detail: `${targetDir} (${pm})`,
    timestampMs: Date.now(),
  });
  const report = await scaffoldApp({
    appName: invocation.appName,
    targetDir,
    pm,
    withExamples: invocation.withExamples,
    dryRun: invocation.dryRun,
  });
  const status = report.dryRun ? "skip" : "ok";
  sink.emit({
    type: "step:done",
    id: "scaffold.app",
    status,
    durationMs: Date.now() - startedAt,
    detail: `${report.files.length} files (${pm}, ${report.withExamples ? "with examples" : "minimal"})`,
    timestampMs: Date.now(),
  });
  sink.emit({
    type: "summary",
    command: "create",
    ok: true,
    exitCode: EXIT_OK,
    durationMs: Date.now() - startedAt,
    counts: { ok: status === "ok" ? 1 : 0, warn: 0, fail: 0, skip: status === "skip" ? 1 : 0 },
    data: {
      targetDir,
      pm,
      files: report.files,
      writtenCount: report.writtenCount,
      dryRun: report.dryRun,
    },
    timestampMs: Date.now(),
  });
  return EXIT_OK;
}
