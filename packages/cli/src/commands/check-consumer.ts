import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  type CliEventSink,
  EXIT_FAILURE,
  EXIT_OK,
  type ExitCode,
  type StepStatus,
} from "../core/events.ts";
import type { CheckProfile } from "../core/parser.ts";
import { isRecord } from "./doctor-deps.ts";

interface LoadedDiagnostic {
  readonly tool: string;
  readonly rule: string;
  readonly file: string;
  readonly line: number;
  readonly severity: "info" | "warn" | "error";
  readonly message: string;
}

interface LoadedCheckReport {
  readonly name: string;
  readonly status: "pass" | "fail" | "skip";
  readonly durationMs: number;
  readonly summary: string;
  readonly diagnostics: readonly LoadedDiagnostic[];
}

interface LoadedTierReport {
  readonly ok: boolean;
  readonly durationMs: number;
  readonly checks: readonly LoadedCheckReport[];
  readonly diagnostics: readonly LoadedDiagnostic[];
}

type RunGuardrailTierFn = (options: {
  readonly tier: CheckProfile;
  readonly cwd: string;
}) => Promise<LoadedTierReport>;

function toDiagnosticSeverity(value: unknown): "info" | "warn" | "error" {
  if (value === "warn" || value === "info") return value;
  return "error";
}

function parseDiagnostic(value: unknown): LoadedDiagnostic | null {
  if (!isRecord(value)) return null;
  return {
    tool: typeof value["tool"] === "string" ? value["tool"] : "guardrails",
    rule: typeof value["rule"] === "string" ? value["rule"] : "unknown",
    file: typeof value["file"] === "string" ? value["file"] : "",
    line: typeof value["line"] === "number" ? value["line"] : 1,
    severity: toDiagnosticSeverity(value["severity"]),
    message: typeof value["message"] === "string" ? value["message"] : "",
  };
}

function parseDiagnostics(raw: unknown): readonly LoadedDiagnostic[] {
  if (!Array.isArray(raw)) return [];
  const diagnostics: LoadedDiagnostic[] = [];
  for (const item of raw) {
    const parsed = parseDiagnostic(item);
    if (parsed) diagnostics.push(parsed);
  }
  return diagnostics;
}

function parseCheckStatus(raw: unknown): LoadedCheckReport["status"] {
  return raw === "pass" || raw === "skip" ? raw : "fail";
}

function parseCheckReport(value: unknown): LoadedCheckReport | null {
  if (!isRecord(value)) return null;
  return {
    name: typeof value["name"] === "string" ? value["name"] : "check",
    status: parseCheckStatus(value["status"]),
    durationMs: typeof value["durationMs"] === "number" ? value["durationMs"] : 0,
    summary: typeof value["summary"] === "string" ? value["summary"] : "",
    diagnostics: parseDiagnostics(value["diagnostics"]),
  };
}

function parseTierReport(value: unknown): LoadedTierReport {
  if (!isRecord(value)) {
    throw new Error("Guardrails runner returned a non-object report.");
  }
  const rawChecks = Array.isArray(value["checks"]) ? value["checks"] : [];
  const checks: LoadedCheckReport[] = [];
  for (const item of rawChecks) {
    const parsed = parseCheckReport(item);
    if (parsed) checks.push(parsed);
  }
  return {
    ok: value["ok"] === true,
    durationMs: typeof value["durationMs"] === "number" ? value["durationMs"] : 0,
    checks,
    diagnostics: parseDiagnostics(value["diagnostics"]),
  };
}

async function loadRunGuardrailTier(): Promise<RunGuardrailTierFn> {
  const bundledPath = path.resolve(import.meta.dirname, "..", "guardrails", "index.js");
  const specifier = existsSync(bundledPath)
    ? pathToFileURL(bundledPath).href
    : "@greyboxed/guardrails";
  const mod: unknown = await import(specifier);
  if (!isRecord(mod) || typeof mod["runGuardrailTier"] !== "function") {
    throw new Error(`Guardrails module at ${specifier} does not export runGuardrailTier.`);
  }
  const runner = mod["runGuardrailTier"];
  return async (options) => {
    const raw: unknown = await runner(options);
    return parseTierReport(raw);
  };
}

function mapStepStatus(status: LoadedCheckReport["status"]): StepStatus {
  if (status === "pass") return "ok";
  if (status === "skip") return "skip";
  return "fail";
}

export async function handleConsumerCheck(
  sink: CliEventSink,
  profile: CheckProfile,
  cwd: string,
  startedAt: number,
): Promise<ExitCode> {
  const commandId = `check.${profile}`;
  const runTier = await loadRunGuardrailTier();
  const report = await runTier({ tier: profile, cwd });
  const counts = { ok: 0, warn: 0, fail: 0, skip: 0 };

  for (const check of report.checks) {
    const stepId = `check.${check.name}`;
    const status = mapStepStatus(check.status);
    counts[status] += 1;
    sink.emit({
      type: "step:start",
      id: stepId,
      label: check.name,
      timestampMs: Date.now(),
    });
    const baseDone = {
      type: "step:done" as const,
      id: stepId,
      status,
      durationMs: check.durationMs,
      detail: check.summary,
      timestampMs: Date.now(),
    };
    sink.emit(
      status === "fail"
        ? { ...baseDone, remediation: `Fix ${check.name} diagnostics and re-run check.` }
        : baseDone,
    );
    for (const diag of check.diagnostics) {
      const baseDiag = {
        type: "diagnostic" as const,
        severity: diag.severity,
        code: diag.rule,
        message: diag.message,
        timestampMs: Date.now(),
      };
      sink.emit(
        diag.file.length > 0 ? { ...baseDiag, path: `${diag.file}:${diag.line}` } : baseDiag,
      );
    }
  }

  const exitCode: ExitCode = report.ok ? EXIT_OK : EXIT_FAILURE;
  sink.emit({
    type: "summary",
    command: commandId,
    ok: report.ok,
    exitCode,
    durationMs: Date.now() - startedAt,
    counts,
    data: { tier: profile, cwd, diagnosticCount: report.diagnostics.length },
    timestampMs: Date.now(),
  });
  return exitCode;
}
