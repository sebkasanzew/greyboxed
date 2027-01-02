import { SimulationHost } from "@greyboxed/sim";
import type { WorkerCommandMessage, WorkerEventMessage } from "./protocol";

let host: SimulationHost | undefined;
let activeEpoch = 0;

function send(message: WorkerEventMessage): void {
  postMessage(message);
}

function requireHost(): SimulationHost {
  if (host === undefined) {
    throw new Error("Simulation worker received command before init");
  }
  return host;
}

function extractErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function handleLoadLevel(
  message: Extract<WorkerCommandMessage, { readonly type: "load_level" }>,
): Promise<void> {
  const currentHost = requireHost();
  try {
    const level = await currentHost.loadLevel(message.level);
    if (host !== currentHost) {
      send({
        type: "error",
        requestId: message.requestId,
        message: "Simulation host was replaced before level load completed",
      });
      return;
    }
    activeEpoch = message.epoch;
    send({
      type: "level_loaded",
      requestId: message.requestId,
      epoch: activeEpoch,
      level,
      initialSnapshot: currentHost.initialSnapshot,
    });
  } catch (error: unknown) {
    send({
      type: "error",
      requestId: message.requestId,
      message: extractErrorMessage(error),
    });
  }
}

function handleInput(message: Extract<WorkerCommandMessage, { readonly type: "input" }>): void {
  if (message.epoch !== activeEpoch) {
    return;
  }
  send({
    type: "step_output",
    epoch: activeEpoch,
    output: requireHost().advance(message.frame),
  });
}

function handleExportReplay(requestId: number): void {
  try {
    send({ type: "replay", requestId, replay: requireHost().buildReplay() });
  } catch (error: unknown) {
    send({ type: "error", requestId, message: extractErrorMessage(error) });
  }
}

function handleSyncCommand(
  message: Exclude<WorkerCommandMessage, { readonly type: "init" | "load_level" }>,
): void {
  if (message.type === "input") {
    handleInput(message);
    return;
  }
  if (message.type === "export_replay") {
    handleExportReplay(message.requestId);
    return;
  }
  host?.dispose();
  host = undefined;
}

async function dispatch(message: WorkerCommandMessage): Promise<void> {
  if (message.type === "init") {
    host = await SimulationHost.create(message.options);
    activeEpoch = 0;
    send({
      type: "ready",
      epoch: activeEpoch,
      level: host.level,
      initialSnapshot: host.initialSnapshot,
    });
    return;
  }
  if (message.type === "load_level") {
    await handleLoadLevel(message);
    return;
  }
  handleSyncCommand(message);
}

addEventListener("message", (event: MessageEvent<WorkerCommandMessage>) => {
  dispatch(event.data).catch((error: unknown) => {
    send({ type: "error", message: extractErrorMessage(error) });
  });
});
