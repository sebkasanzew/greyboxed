import { SimulationHost } from "@greyboxed/sim";
import type { WorkerCommandMessage, WorkerEventMessage } from "./protocol";

let host: SimulationHost | undefined;

function send(message: WorkerEventMessage): void {
  postMessage(message);
}

function requireHost(): SimulationHost {
  if (host === undefined) {
    throw new Error("Simulation worker received command before init");
  }
  return host;
}

function handleSyncCommand(
  message: Exclude<WorkerCommandMessage, { readonly type: "init" }>,
): void {
  if (message.type === "input") {
    send({ type: "step_output", output: requireHost().advance(message.frame) });
    return;
  }
  if (message.type === "export_replay") {
    send({ type: "replay", requestId: message.requestId, replay: requireHost().buildReplay() });
    return;
  }
  host?.dispose();
  host = undefined;
}

async function dispatch(message: WorkerCommandMessage): Promise<void> {
  if (message.type === "init") {
    host = await SimulationHost.create(message.options);
    send({
      type: "ready",
      level: host.level,
      initialSnapshot: host.initialSnapshot,
    });
    return;
  }
  handleSyncCommand(message);
}

addEventListener("message", (event: MessageEvent<WorkerCommandMessage>) => {
  dispatch(event.data).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    send({ type: "error", message });
  });
});
