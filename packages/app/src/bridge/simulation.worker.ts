import type { BridgeCommandMessage, BridgeEventMessage, InputFrame } from "@greyboxed/contracts";
import { SimulationHost } from "./simulation-host";

let host: SimulationHost | undefined;

function send(message: BridgeEventMessage): void {
  postMessage(message);
}

function handleInput(frame: InputFrame): void {
  if (host === undefined) {
    throw new Error("Received input before init");
  }
  send({ type: "snapshots", snapshots: host.advance(frame) });
}

async function handle(message: BridgeCommandMessage): Promise<void> {
  if (message.type === "init") {
    host = await SimulationHost.create(message.options);
    send({ type: "ready", level: host.level, snapshots: host.snapshots });
    return;
  }
  if (message.type === "input") {
    handleInput(message.frame);
    return;
  }
  host?.dispose();
  host = undefined;
}

addEventListener("message", (event: MessageEvent<BridgeCommandMessage>) => {
  handle(event.data).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    send({ type: "error", message });
  });
});
