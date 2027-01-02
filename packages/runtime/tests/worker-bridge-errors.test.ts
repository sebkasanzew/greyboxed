import {
  DEFAULT_LEVEL_CONFIG,
  INITIAL_TICK,
  type Replay,
  type SimulationSnapshot,
  seed,
} from "@greyboxed/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WorkerCommandMessage, WorkerEventMessage } from "../src/bridge/protocol";
import { createWorkerBridge } from "../src/bridge/worker-bridge";

const EMPTY_SNAPSHOT: SimulationSnapshot = {
  tick: INITIAL_TICK,
  seed: seed(1),
  entities: [],
};

const EMPTY_REPLAY: Replay = {
  header: {
    seed: seed(1),
    levelId: DEFAULT_LEVEL_CONFIG.id,
    tickRate: 60,
    physicsRuntime: { id: "rapier", version: "0.0.0" },
  },
  frames: [],
};

type MessageListener = (event: MessageEvent<WorkerEventMessage>) => void;

class FakeWorker implements Worker {
  static latest: FakeWorker | undefined;
  readonly sent: WorkerCommandMessage[] = [];
  private readonly messageListeners = new Set<MessageListener>();
  terminated = false;
  onmessage: ((this: Worker, ev: MessageEvent) => unknown) | null = null;
  onmessageerror: ((this: Worker, ev: MessageEvent) => unknown) | null = null;
  onerror: ((this: AbstractWorker, ev: ErrorEvent) => unknown) | null = null;

  constructor(_scriptURL: string | URL, _options?: WorkerOptions) {
    FakeWorker.latest = this;
  }

  addEventListener(type: string, listener: EventListenerOrEventListenerObject | null): void {
    if (type === "message" && typeof listener === "function") {
      this.messageListeners.add(listener);
    }
  }

  removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null): void {
    if (type === "message" && typeof listener === "function") {
      this.messageListeners.delete(listener);
    }
  }

  dispatchEvent(_event: Event): boolean {
    return true;
  }

  postMessage(message: WorkerCommandMessage): void {
    this.sent.push(message);
  }

  emit(message: WorkerEventMessage): void {
    const event = new MessageEvent<WorkerEventMessage>("message", { data: message });
    for (const listener of this.messageListeners) {
      listener(event);
    }
  }

  terminate(): void {
    this.terminated = true;
  }
}

function getLatestWorker(): FakeWorker {
  const worker = FakeWorker.latest;
  if (worker === undefined) {
    throw new Error("Expected FakeWorker instance to have been constructed");
  }
  return worker;
}

function createDeferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
} {
  let resolveFn: ((value: T) => void) | undefined;
  const promise = new Promise<T>((resolve) => {
    resolveFn = resolve;
  });
  return {
    promise,
    resolve(value: T): void {
      resolveFn?.(value);
    },
  };
}

function findLastRequestId(
  sent: readonly WorkerCommandMessage[],
  type: "load_level" | "export_replay",
): number {
  for (let i = sent.length - 1; i >= 0; i -= 1) {
    const message = sent[i];
    if (message?.type === type) {
      return message.requestId;
    }
  }
  throw new Error(`Expected ${type} command with requestId`);
}

afterEach(() => {
  FakeWorker.latest = undefined;
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.doUnmock("@greyboxed/sim");
});

describe("WorkerSimulationBridge error handling", () => {
  it("isolates a request-scoped worker error so unrelated pending requests still resolve", async () => {
    vi.stubGlobal("Worker", FakeWorker);

    const bridgePromise = createWorkerBridge({ level: DEFAULT_LEVEL_CONFIG });
    const worker = getLatestWorker();
    worker.emit({
      type: "ready",
      epoch: 0,
      level: DEFAULT_LEVEL_CONFIG,
      initialSnapshot: EMPTY_SNAPSHOT,
    });
    const bridge = await bridgePromise;

    const levelPromise = bridge.loadLevel(DEFAULT_LEVEL_CONFIG);
    const replayPromise = bridge.exportReplay();
    const levelRequestId = findLastRequestId(worker.sent, "load_level");
    const replayRequestId = findLastRequestId(worker.sent, "export_replay");

    expect(() => {
      worker.emit({ type: "error", requestId: levelRequestId, message: "invalid level" });
    }).not.toThrow();

    await expect(levelPromise).rejects.toThrow("invalid level");

    worker.emit({ type: "replay", requestId: replayRequestId, replay: EMPTY_REPLAY });
    await expect(replayPromise).resolves.toEqual(EMPTY_REPLAY);

    bridge.dispose();
  });

  it("rejects all pending requests and throws on an unattributed worker error", async () => {
    vi.stubGlobal("Worker", FakeWorker);

    const bridgePromise = createWorkerBridge({ level: DEFAULT_LEVEL_CONFIG });
    const worker = getLatestWorker();
    worker.emit({
      type: "ready",
      epoch: 0,
      level: DEFAULT_LEVEL_CONFIG,
      initialSnapshot: EMPTY_SNAPSHOT,
    });
    const bridge = await bridgePromise;

    const levelPromise = bridge.loadLevel(DEFAULT_LEVEL_CONFIG);
    const replayPromise = bridge.exportReplay();

    expect(() => {
      worker.emit({ type: "error", message: "fatal worker crash" });
    }).toThrow("fatal worker crash");

    await expect(levelPromise).rejects.toThrow("fatal worker crash");
    await expect(replayPromise).rejects.toThrow("fatal worker crash");

    bridge.dispose();
  });
});

describe("simulation.worker load_level stale-host handling", () => {
  it("responds with an error for requestId when host is replaced while loadLevel is in flight", async () => {
    const deferredLoad = createDeferred<typeof DEFAULT_LEVEL_CONFIG>();
    const posted: WorkerEventMessage[] = [];
    const handlers: ((event: MessageEvent<WorkerCommandMessage>) => void)[] = [];
    let hostCount = 0;

    vi.stubGlobal("postMessage", (message: WorkerEventMessage) => {
      posted.push(message);
    });
    vi.stubGlobal(
      "addEventListener",
      (type: string, listener: (event: MessageEvent<WorkerCommandMessage>) => void) => {
        if (type === "message") {
          handlers.push(listener);
        }
      },
    );

    vi.doMock("@greyboxed/sim", () => ({
      SimulationHost: {
        create: vi.fn(() => {
          hostCount += 1;
          const isFirstHost = hostCount === 1;
          return Promise.resolve({
            level: DEFAULT_LEVEL_CONFIG,
            initialSnapshot: EMPTY_SNAPSHOT,
            loadLevel: () =>
              isFirstHost ? deferredLoad.promise : Promise.resolve(DEFAULT_LEVEL_CONFIG),
            advance: vi.fn(),
            buildReplay: () => EMPTY_REPLAY,
            dispose: vi.fn(),
          });
        }),
      },
    }));

    vi.resetModules();
    await import("../src/bridge/simulation.worker");

    const dispatch = (data: WorkerCommandMessage): void => {
      const event = new MessageEvent<WorkerCommandMessage>("message", { data });
      for (const handler of handlers) {
        handler(event);
      }
    };

    dispatch({ type: "init", options: {} });
    await vi.waitFor(() => {
      expect(posted.some((m) => m.type === "ready")).toBe(true);
    });

    dispatch({ type: "load_level", requestId: 42, epoch: 1, level: DEFAULT_LEVEL_CONFIG });
    dispatch({ type: "init", options: {} });
    await vi.waitFor(() => {
      expect(posted.filter((m) => m.type === "ready")).toHaveLength(2);
    });

    deferredLoad.resolve(DEFAULT_LEVEL_CONFIG);
    await vi.waitFor(() => {
      expect(posted).toContainEqual({
        type: "error",
        requestId: 42,
        message: "Simulation host was replaced before level load completed",
      });
    });
    expect(posted.some((m) => m.type === "level_loaded")).toBe(false);
  });
});
