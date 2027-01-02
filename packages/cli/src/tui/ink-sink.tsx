import { Writable } from "node:stream";
import { render } from "ink";
import type {
  CliEvent,
  CliEventSink,
  DiagnosticEvent,
  StepDoneEvent,
  StepStartEvent,
  StepUpdateEvent,
  SummaryEvent,
  TextOutputStream,
} from "../core/events.ts";
import { CliDashboard, type StepViewModel } from "./app.tsx";

export interface InkSinkOptions {
  readonly command: string;
  readonly stdout: TextOutputStream;
}

function asInkStdout(stream: TextOutputStream): NodeJS.WritableStream {
  return stream instanceof Writable ? stream : process.stdout;
}

function optionalFields(detail?: string, remediation?: string) {
  return {
    ...(detail !== undefined ? { detail } : {}),
    ...(remediation !== undefined ? { remediation } : {}),
  };
}

function toStepModel(
  event: StepStartEvent | StepUpdateEvent | StepDoneEvent,
  existing: StepViewModel | undefined,
): StepViewModel {
  if (event.type === "step:start") {
    return {
      id: event.id,
      label: event.label,
      status: "running",
      ...optionalFields(event.detail),
    };
  }
  const label = existing?.label ?? event.id;
  if (event.type === "step:update") {
    return { id: event.id, label, status: existing?.status ?? "running", detail: event.message };
  }
  return {
    id: event.id,
    label,
    status: event.status,
    ...optionalFields(event.detail, event.remediation),
  };
}

export function createInkSink(options: InkSinkOptions): CliEventSink {
  const stepMap = new Map<string, StepViewModel>();
  const diagnostics: DiagnosticEvent[] = [];
  let summary: SummaryEvent | null = null;

  const renderElement = () => (
    <CliDashboard
      command={options.command}
      steps={[...stepMap.values()]}
      diagnostics={[...diagnostics]}
      summary={summary}
    />
  );

  const instance = render(renderElement(), {
    stdout: asInkStdout(options.stdout),
    patchConsole: false,
    exitOnCtrlC: false,
  });

  const applyEvent = (event: CliEvent): void => {
    if (event.type === "diagnostic") {
      diagnostics.push(event);
      return;
    }
    if (event.type === "summary") {
      summary = event;
      return;
    }
    stepMap.set(event.id, toStepModel(event, stepMap.get(event.id)));
  };

  return {
    emit(event) {
      applyEvent(event);
      instance.rerender(renderElement());
    },
    async finish() {
      instance.rerender(renderElement());
      instance.unmount();
      await instance.waitUntilExit();
    },
  };
}
