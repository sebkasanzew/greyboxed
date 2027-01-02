export const EXIT_OK = 0;
export const EXIT_FAILURE = 1;
export const EXIT_USAGE = 2;

export type ExitCode = typeof EXIT_OK | typeof EXIT_FAILURE | typeof EXIT_USAGE;

export type StepStatus = "ok" | "warn" | "fail" | "skip";

export type DiagnosticSeverity = "info" | "warn" | "error";

export interface StepStartEvent {
  readonly type: "step:start";
  readonly id: string;
  readonly label: string;
  readonly detail?: string;
  readonly timestampMs: number;
}

export interface StepUpdateEvent {
  readonly type: "step:update";
  readonly id: string;
  readonly message: string;
  readonly progress?: number;
  readonly timestampMs: number;
}

export interface StepDoneEvent {
  readonly type: "step:done";
  readonly id: string;
  readonly status: StepStatus;
  readonly durationMs: number;
  readonly detail?: string;
  readonly remediation?: string;
  readonly timestampMs: number;
}

export interface DiagnosticEvent {
  readonly type: "diagnostic";
  readonly severity: DiagnosticSeverity;
  readonly code: string;
  readonly message: string;
  readonly path?: string;
  readonly remediation?: string;
  readonly timestampMs: number;
}

export interface SummaryCounts {
  readonly ok: number;
  readonly warn: number;
  readonly fail: number;
  readonly skip: number;
}

export interface SummaryEvent {
  readonly type: "summary";
  readonly command: string;
  readonly ok: boolean;
  readonly exitCode: ExitCode;
  readonly durationMs: number;
  readonly counts: SummaryCounts;
  readonly data?: Record<string, unknown>;
  readonly timestampMs: number;
}

export type CliEvent =
  StepStartEvent | StepUpdateEvent | StepDoneEvent | DiagnosticEvent | SummaryEvent;

export interface CliJsonEnvelope {
  readonly schemaVersion: 1;
  readonly command: string;
  readonly ok: boolean;
  readonly exitCode: ExitCode;
  readonly events: readonly CliEvent[];
  readonly summary: SummaryEvent;
}

export interface TextOutputStream {
  write(chunk: string): boolean | void;
}

export interface CliEventSink {
  emit(event: CliEvent): void;
  finish(): Promise<void>;
}
