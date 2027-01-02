import {
  type CliEvent,
  type CliEventSink,
  type CliJsonEnvelope,
  EXIT_OK,
  type SummaryEvent,
  type TextOutputStream,
} from "./events.ts";
import type { OutputModeSelection } from "./mode.ts";

export interface TuiSinkFactoryInput {
  readonly command: string;
  readonly stdout: TextOutputStream;
}

export type TuiSinkLoader = (input: TuiSinkFactoryInput) => Promise<CliEventSink>;

export function createJsonSink(command: string, stdout: TextOutputStream): CliEventSink {
  const events: CliEvent[] = [];
  let summary: SummaryEvent | null = null;

  return {
    emit(event) {
      events.push(event);
      if (event.type === "summary") {
        summary = event;
      }
    },
    async finish() {
      const resolvedSummary: SummaryEvent = summary ?? {
        type: "summary",
        command,
        ok: true,
        exitCode: EXIT_OK,
        durationMs: 0,
        counts: { ok: 0, warn: 0, fail: 0, skip: 0 },
        timestampMs: Date.now(),
      };
      const envelope: CliJsonEnvelope = {
        schemaVersion: 1,
        command,
        ok: resolvedSummary.ok,
        exitCode: resolvedSummary.exitCode,
        events,
        summary: resolvedSummary,
      };
      stdout.write(`${JSON.stringify(envelope, null, 2)}\n`);
    },
  };
}

export function createNdjsonSink(stdout: TextOutputStream): CliEventSink {
  return {
    emit(event) {
      stdout.write(`${JSON.stringify(event)}\n`);
    },
    async finish() {},
  };
}

async function defaultLoadTuiSink(input: TuiSinkFactoryInput): Promise<CliEventSink> {
  const mod = await import("../tui/ink-sink.tsx");
  return mod.createInkSink(input);
}

export async function createEventSink(
  selection: OutputModeSelection,
  command: string,
  stdout: TextOutputStream,
  loadTuiSink: TuiSinkLoader = defaultLoadTuiSink,
): Promise<CliEventSink> {
  if (selection.format === "ndjson") {
    return createNdjsonSink(stdout);
  }
  if (selection.mode === "json") {
    return createJsonSink(command, stdout);
  }
  return loadTuiSink({ command, stdout });
}
