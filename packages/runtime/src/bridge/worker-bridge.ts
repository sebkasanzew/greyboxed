import type {
  InputSource,
  LevelConfig,
  LevelConfigInput,
  RenderFrame,
  Replay,
  SimulationBridge,
  SimulationBridgeOptions,
  SimulationSnapshot,
} from "@greyboxed/contracts";
import { SimulationFramePacer } from "@greyboxed/sim";
import type { WorkerCommandMessage, WorkerEventMessage } from "./protocol";

interface PendingRequest<T> {
  resolve(value: T): void;
  reject(error: Error): void;
}

function resolvePending<T>(map: Map<number, PendingRequest<T>>, requestId: number, value: T): void {
  const pending = map.get(requestId);
  if (pending !== undefined) {
    map.delete(requestId);
    pending.resolve(value);
  }
}

function rejectPending<T>(
  map: Map<number, PendingRequest<T>>,
  requestId: number,
  error: Error,
): boolean {
  const pending = map.get(requestId);
  if (pending === undefined) {
    return false;
  }
  map.delete(requestId);
  pending.reject(error);
  return true;
}

function rejectAllPending<T>(map: Map<number, PendingRequest<T>>, error: Error): void {
  for (const pending of map.values()) {
    pending.reject(error);
  }
  map.clear();
}

class WorkerSimulationBridge implements SimulationBridge {
  readonly runtime = "worker";
  private currentLevel: LevelConfig;
  private activeEpoch: number;
  private nextEpoch: number;
  private readonly worker: Worker;
  private readonly pacer: SimulationFramePacer;
  private readonly pendingReplays = new Map<number, PendingRequest<Replay>>();
  private readonly pendingLevelLoads = new Map<number, PendingRequest<LevelConfig>>();
  private nextRequestId = 1;

  constructor(
    worker: Worker,
    epoch: number,
    level: LevelConfig,
    initialSnapshot: SimulationSnapshot,
  ) {
    this.worker = worker;
    this.activeEpoch = epoch;
    this.nextEpoch = epoch + 1;
    this.currentLevel = level;
    this.pacer = new SimulationFramePacer({ initialSnapshot });
    worker.addEventListener("message", this.onMessage);
  }

  get level(): LevelConfig {
    return this.currentLevel;
  }

  advanceFrame(deltaSeconds: number, inputSource: InputSource): RenderFrame {
    return this.pacer.paceFrame(deltaSeconds, inputSource, (frame) => {
      this.post({ type: "input", epoch: this.activeEpoch, frame });
    });
  }

  loadLevel(level: LevelConfigInput): Promise<LevelConfig> {
    const requestId = this.allocateRequestId();
    const epoch = this.nextEpoch;
    this.nextEpoch += 1;
    return new Promise((resolve, reject) => {
      this.pendingLevelLoads.set(requestId, { resolve, reject });
      this.post({ type: "load_level", requestId, epoch, level });
    });
  }

  exportReplay(): Promise<Replay> {
    const requestId = this.allocateRequestId();
    return new Promise((resolve, reject) => {
      this.pendingReplays.set(requestId, { resolve, reject });
      this.post({ type: "export_replay", requestId });
    });
  }

  dispose(): void {
    rejectAllPending(
      this.pendingReplays,
      new Error("SimulationBridge disposed before replay export completed"),
    );
    rejectAllPending(
      this.pendingLevelLoads,
      new Error("SimulationBridge disposed before level load completed"),
    );
    this.worker.removeEventListener("message", this.onMessage);
    this.post({ type: "dispose" });
    this.worker.terminate();
  }

  private allocateRequestId(): number {
    const requestId = this.nextRequestId;
    this.nextRequestId += 1;
    return requestId;
  }

  private post(message: WorkerCommandMessage): void {
    this.worker.postMessage(message);
  }

  private handleError(message: Extract<WorkerEventMessage, { type: "error" }>): void {
    const failure = new Error(`Simulation worker failed: ${message.message}`);
    if (message.requestId !== undefined) {
      const handled =
        rejectPending(this.pendingLevelLoads, message.requestId, failure) ||
        rejectPending(this.pendingReplays, message.requestId, failure);
      if (handled) {
        // Intentional per-request error isolation: keep unrelated pending requests alive.
        return;
      }
    }
    rejectAllPending(this.pendingReplays, failure);
    rejectAllPending(this.pendingLevelLoads, failure);
    throw failure;
  }

  private handleResultMessage(
    message: Extract<WorkerEventMessage, { type: "level_loaded" | "replay" }>,
  ): void {
    if (message.type === "level_loaded") {
      this.activeEpoch = message.epoch;
      this.currentLevel = message.level;
      this.pacer.reset(message.initialSnapshot);
      resolvePending(this.pendingLevelLoads, message.requestId, message.level);
      return;
    }
    resolvePending(this.pendingReplays, message.requestId, message.replay);
  }

  private readonly onMessage = (event: MessageEvent<WorkerEventMessage>): void => {
    const message = event.data;
    if (message.type === "step_output") {
      this.handleStepOutput(message);
      return;
    }
    if (message.type === "error") {
      this.handleError(message);
      return;
    }
    if (message.type !== "ready") {
      this.handleResultMessage(message);
    }
  };

  private handleStepOutput(message: Extract<WorkerEventMessage, { type: "step_output" }>): void {
    if (message.epoch === this.activeEpoch) {
      this.pacer.ingestStepOutput(message.output);
    }
  }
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
  const { epoch, level, initialSnapshot } = await ready;
  return new WorkerSimulationBridge(worker, epoch, level, initialSnapshot);
}
