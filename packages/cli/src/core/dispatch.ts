import { handleConsumerCheck } from "../commands/check-consumer.ts";
import { detectPackageManager } from "../commands/package-manager.ts";
import { isThinConsumerApp } from "../commands/project-mode.ts";
import {
  resolveConsumerScriptCommand,
  resolveScriptCommand,
  type ScriptCommandSpec,
} from "../commands/script-commands.ts";
import { handleConsumerVite } from "../commands/vite-consumer.ts";
import {
  type CliEventSink,
  EXIT_FAILURE,
  EXIT_OK,
  type ExitCode,
  type TextOutputStream,
} from "./events.ts";
import {
  type HandlerContext,
  handleCreate,
  handleDoctor,
  handleHelp,
  handleVersion,
} from "./handlers.ts";
import { handleSkills } from "./handlers-skills.ts";
import { detectOutputMode } from "./mode.ts";
import { type CliInvocation, parseCliArgs, parseCreateArgs } from "./parser.ts";
import { createEventSink, type TuiSinkLoader } from "./reporter.ts";
import { spawnCommandRunner } from "./runner.ts";
import { handleUpgrade } from "./upgrade-handler.ts";

export interface RunCliDeps extends HandlerContext {
  readonly stdout: TextOutputStream;
  readonly stderr: TextOutputStream;
  readonly isTTY: boolean;
  readonly loadTuiSink?: TuiSinkLoader;
}

function formatFailureDetail(stderr: string, stdout: string, exitCode: number): string {
  return (stderr.trim() || stdout.trim()).slice(0, 400) || `Exited with code ${exitCode}`;
}

function emitScriptOutcome(
  sink: CliEventSink,
  spec: ScriptCommandSpec,
  commandLine: string,
  durationMs: number,
  result: { readonly exitCode: number; readonly stdout: string; readonly stderr: string },
): ExitCode {
  const ok = result.exitCode === 0;
  const detail = ok
    ? result.stdout.trim().slice(0, 240) || "completed"
    : formatFailureDetail(result.stderr, result.stdout, result.exitCode);
  const doneBase = {
    type: "step:done" as const,
    id: spec.id,
    status: ok ? ("ok" as const) : ("fail" as const),
    durationMs,
    detail,
    timestampMs: Date.now(),
  };
  sink.emit(
    ok
      ? doneBase
      : { ...doneBase, remediation: `Inspect output from \`${commandLine}\` and fix the error.` },
  );
  const exitCode: ExitCode = ok ? EXIT_OK : EXIT_FAILURE;
  sink.emit({
    type: "summary",
    command: spec.id,
    ok,
    exitCode,
    durationMs,
    counts: { ok: ok ? 1 : 0, warn: 0, fail: ok ? 0 : 1, skip: 0 },
    timestampMs: Date.now(),
  });
  return exitCode;
}

async function executeScript(
  sink: CliEventSink,
  spec: ScriptCommandSpec,
  dryRun: boolean,
  deps: RunCliDeps,
  startedAt: number,
): Promise<ExitCode> {
  const commandLine = `${spec.command} ${spec.args.join(" ")}`;
  sink.emit({
    type: "step:start",
    id: spec.id,
    label: spec.label,
    detail: commandLine,
    timestampMs: Date.now(),
  });
  if (dryRun) {
    sink.emit({
      type: "step:done",
      id: spec.id,
      status: "skip",
      durationMs: Date.now() - startedAt,
      detail: `dry-run: ${commandLine}`,
      timestampMs: Date.now(),
    });
    sink.emit({
      type: "summary",
      command: spec.id,
      ok: true,
      exitCode: EXIT_OK,
      durationMs: Date.now() - startedAt,
      counts: { ok: 0, warn: 0, fail: 0, skip: 1 },
      data: { dryRun: true, command: spec.command, args: spec.args },
      timestampMs: Date.now(),
    });
    return EXIT_OK;
  }
  const runner = deps.runCommand ?? spawnCommandRunner;
  const result = await runner({
    command: spec.command,
    args: spec.args,
    cwd: deps.cwd,
    env: deps.env,
  });
  return emitScriptOutcome(sink, spec, commandLine, Date.now() - startedAt, result);
}

function resolveInvocationSpec(invocation: CliInvocation): ScriptCommandSpec | null {
  if (invocation.kind === "check") {
    return resolveScriptCommand("check", { profile: invocation.profile });
  }
  if (invocation.kind === "assets") {
    return resolveScriptCommand("assets", { assetAction: invocation.action });
  }
  if (invocation.kind === "levels") {
    return resolveScriptCommand("levels", { levelAction: invocation.action });
  }
  if (invocation.kind === "dev" || invocation.kind === "build") {
    return resolveScriptCommand(invocation.kind);
  }
  return null;
}

async function executeConsumerCommand(
  invocation: CliInvocation,
  sink: CliEventSink,
  deps: RunCliDeps,
  startedAt: number,
  silentLogs: boolean,
): Promise<ExitCode | null> {
  if (!isThinConsumerApp(deps.cwd)) return null;
  if (invocation.kind === "check") {
    if (invocation.dryRun) {
      const pm = detectPackageManager(deps.env, deps.cwd);
      const spec = resolveConsumerScriptCommand("check", pm, { profile: invocation.profile });
      return executeScript(sink, spec, true, deps, startedAt);
    }
    return handleConsumerCheck(sink, invocation.profile, deps.cwd, startedAt);
  }
  if (invocation.kind === "dev" || invocation.kind === "build") {
    if (invocation.dryRun) {
      const pm = detectPackageManager(deps.env, deps.cwd);
      const spec = resolveConsumerScriptCommand(invocation.kind, pm);
      return executeScript(sink, spec, true, deps, startedAt);
    }
    return handleConsumerVite(sink, invocation.kind, deps.cwd, startedAt, silentLogs);
  }
  return null;
}

async function executeInvocation(
  invocation: CliInvocation,
  sink: CliEventSink,
  deps: RunCliDeps,
  silentLogs: boolean,
): Promise<ExitCode> {
  const startedAt = Date.now();
  if (invocation.kind === "help") return handleHelp(sink, invocation.commandName, startedAt);
  if (invocation.kind === "version") return handleVersion(sink, startedAt);
  if (invocation.kind === "doctor") return handleDoctor(sink, invocation, deps, startedAt);
  if (invocation.kind === "skills") return handleSkills(sink, invocation, deps, startedAt);
  if (invocation.kind === "upgrade") return handleUpgrade(sink, invocation, deps, startedAt);
  if (invocation.kind === "create") return handleCreate(sink, invocation, deps, startedAt);
  const consumerExit = await executeConsumerCommand(invocation, sink, deps, startedAt, silentLogs);
  if (consumerExit !== null) return consumerExit;
  const spec = resolveInvocationSpec(invocation);
  if (!spec) return EXIT_FAILURE;
  return executeScript(sink, spec, invocation.dryRun, deps, startedAt);
}

async function runWithParser(
  argv: readonly string[],
  parser: typeof parseCliArgs,
  deps: RunCliDeps,
): Promise<ExitCode> {
  const mode = detectOutputMode({ argv, env: deps.env, isTTY: deps.isTTY });
  const parsed = parser(argv);
  const commandLabel = parsed.ok ? parsed.invocation.kind : "usage";
  const sink = await createEventSink(mode, commandLabel, deps.stdout, deps.loadTuiSink);
  if (!parsed.ok) {
    sink.emit({
      type: "diagnostic",
      severity: "error",
      code: "cli.usage",
      message: parsed.message,
      remediation: parsed.usage,
      timestampMs: Date.now(),
    });
    sink.emit({
      type: "summary",
      command: commandLabel,
      ok: false,
      exitCode: parsed.exitCode,
      durationMs: 0,
      counts: { ok: 0, warn: 0, fail: 1, skip: 0 },
      timestampMs: Date.now(),
    });
    await sink.finish();
    return parsed.exitCode;
  }
  const exitCode = await executeInvocation(parsed.invocation, sink, deps, mode.mode !== "human");
  await sink.finish();
  return exitCode;
}

export function runCli(argv: readonly string[], deps: RunCliDeps): Promise<ExitCode> {
  return runWithParser(argv, parseCliArgs, deps);
}

export function runCreateCli(argv: readonly string[], deps: RunCliDeps): Promise<ExitCode> {
  return runWithParser(argv, parseCreateArgs, deps);
}
