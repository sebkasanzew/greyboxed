import type {
  InputSource,
  LevelConfig,
  RenderFrame,
  Replay,
  SimulationBridge,
  SimulationBridgeOptions,
  SimulationSnapshot,
} from "@greyboxed/contracts";
import { SimulationFramePacer } from "@greyboxed/sim";
import type { WorkerCommandMessage, WorkerEventMessage } from "./protocol";

interface PendingReplayRequest {
  resolve(replay: Replay): void;
  reject(error: Error): void;
}

class WorkerSimulationBridge implements SimulationBridge {
  readonly runtime = "worker";
  readonly level: LevelConfig;
  private readonly worker: Worker;
  private readonly pacer: SimulationFramePacer;
  private readonly pendingReplays = new Map<number, PendingReplayRequest>();
  private nextRequestId = 1;

  constructor(worker: Worker, level: LevelConfig, initialSnapshot: SimulationSnapshot) {
    this.worker = worker;
    this.level = level;
    this.pacer = new SimulationFramePacer({ initialSnapshot });
    worker.addEventListener("message", this.onMessage);
  }

  advanceFrame(deltaSeconds: number, inputSource: InputSource): RenderFrame {
    return this.pacer.paceFrame(deltaSeconds, inputSource, (frame) => {
      this.post({ type: "input", frame });
    });
  }

  exportReplay(): Promise<Replay> {
    const requestId = this.nextRequestId;
    this.nextRequestId += 1;
    return new Promise((resolve, reject) => {
      this.pendingReplays.set(requestId, { resolve, reject });
      this.post({ type: "export_replay", requestId });
    });
  }

  dispose(): void {
    this.rejectPendingReplays(
      new Error("SimulationBridge disposed before replay export completed"),
    );
    this.worker.removeEventListener("message", this.onMessage);
    this.post({ type: "dispose" });
    this.worker.terminate();
  }

  private post(message: WorkerCommandMessage): void {
    this.worker.postMessage(message);
  }

  private resolveReplay(requestId: number, replay: Replay): void {
    const pending = this.pendingReplays.get(requestId);
    if (pending !== undefined) {
      this.pendingReplays.delete(requestId);
      pending.resolve(replay);
    }
  }

  private rejectPendingReplays(error: Error): void {
    for (const pending of this.pendingReplays.values()) {
      pending.reject(error);
    }
    this.pendingReplays.clear();
  }

  private readonly onMessage = (event: MessageEvent<WorkerEventMessage>): void => {
    const message = event.data;
    if (message.type === "step_output") {
      this.pacer.ingestStepOutput(message.output);
      return;
    }
    if (message.type === "replay") {
      this.resolveReplay(message.requestId, message.replay);
      return;
    }
    if (message.type === "error") {
      const failure = new Error(`Simulation worker failed: ${message.message}`);
      this.rejectPendingReplays(failure);
      throw failure;
    }
  };
}

function waitForReady(worker: Worker): Promise<Extract<WorkerEventMessage, { type: "ready" }>> {
  return new Promise((resolve, reject) => {
    const onMessage = (event: MessageEvent<WorkerEventMessage>): void => {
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
  const init: WorkerCommandMessage = { type: "init", options };
  worker.postMessage(init);
  const { level, initialSnapshot } = await ready;
  return new WorkerSimulationBridge(worker, level, initialSnapshot);
}
