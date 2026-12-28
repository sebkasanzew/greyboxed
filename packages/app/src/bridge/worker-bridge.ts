import type {
  BridgeCommandMessage,
  BridgeEventMessage,
  InputFrame,
  LevelConfig,
  SimulationBridge,
  SimulationBridgeOptions,
  SnapshotListener,
  SnapshotPair,
} from "@greyboxed/contracts";

class WorkerSimulationBridge implements SimulationBridge {
  readonly runtime = "worker";
  readonly level: LevelConfig;
  private readonly worker: Worker;
  private readonly listeners = new Set<SnapshotListener>();
  private latest: SnapshotPair;

  constructor(worker: Worker, level: LevelConfig, initial: SnapshotPair) {
    this.worker = worker;
    this.level = level;
    this.latest = initial;
    worker.addEventListener("message", this.onMessage);
  }

  submitInput(frame: InputFrame): void {
    this.post({ type: "input", frame });
  }

  onSnapshots(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.latest);
    return () => {
      this.listeners.delete(listener);
    };
  }

  dispose(): void {
    this.listeners.clear();
    this.worker.removeEventListener("message", this.onMessage);
    this.post({ type: "dispose" });
    this.worker.terminate();
  }

  private post(message: BridgeCommandMessage): void {
    this.worker.postMessage(message);
  }

  private readonly onMessage = (event: MessageEvent<BridgeEventMessage>): void => {
    const message = event.data;
    if (message.type === "snapshots") {
      this.latest = message.snapshots;
      for (const listener of this.listeners) {
        listener(message.snapshots);
      }
    } else if (message.type === "error") {
      throw new Error(`Simulation worker failed: ${message.message}`);
    }
  };
}

function waitForReady(worker: Worker): Promise<Extract<BridgeEventMessage, { type: "ready" }>> {
  return new Promise((resolve, reject) => {
    const onMessage = (event: MessageEvent<BridgeEventMessage>): void => {
      const message = event.data;
      if (message.type === "ready") {
        worker.removeEventListener("message", onMessage);
        resolve(message);
      } else if (message.type === "error") {
        worker.removeEventListener("message", onMessage);
        reject(new Error(`Simulation worker failed to start: ${message.message}`));
      }
    };
    worker.addEventListener("message", onMessage);
  });
}

export async function createWorkerBridge(
  options: SimulationBridgeOptions,
): Promise<SimulationBridge> {
  const worker = new Worker(new URL("./simulation.worker.ts", import.meta.url), {
    type: "module",
    name: "greyboxed-simulation",
  });
  const ready = waitForReady(worker);
  const init: BridgeCommandMessage = { type: "init", options };
  worker.postMessage(init);
  const { level, snapshots } = await ready;
  return new WorkerSimulationBridge(worker, level, snapshots);
}
