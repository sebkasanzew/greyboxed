import {
  allocateTransformBuffer,
  interpolateTransformBuffers,
  TRANSFORM_STRIDE,
} from "@greyboxed/contracts";

void import("@greyboxed/ui/select-control.css");

import type { InstancedPoolView } from "@greyboxed/render-three";
import {
  createUiSelect,
  ensureUiSelectRegistered,
  type UiSelectHandle,
  type UiSelectOption,
} from "@greyboxed/ui";
import type {
  CrowdWorkerCommand,
  CrowdWorkerEvent,
  CrowdWorkerFrameEvent,
} from "./crowd-benchmark-protocol";
import {
  type CrowdBenchmarkStats,
  getRequiredElement,
  type PendingStep,
  parseInitialEntityCount,
  renderLiveMetrics,
  reportCrowdError,
  settleWorkerEvent,
  toErrorMessage,
} from "./crowd-benchmark-ui";

declare global {
  interface Window {
    crowdBenchmarkStats?: CrowdBenchmarkStats;
    crowdBenchmarkError?: string;
  }
}

const BYTES_PER_ENTITY_FLOAT32 = TRANSFORM_STRIDE * Float32Array.BYTES_PER_ELEMENT;
const WARMUP_FRAMES = 6;
const DEFAULT_ENTITY_COUNT = 2000;
const ENTITY_COUNT_OPTIONS: readonly UiSelectOption[] = [
  { value: "100", label: "100" },
  { value: "500", label: "500" },
  { value: "1000", label: "1000" },
  { value: "2000", label: "2000" },
];

class CrowdBenchmarkController {
  private readonly view: InstancedPoolView;
  private readonly worker = new Worker(new URL("./crowd-benchmark.worker.ts", import.meta.url), {
    type: "module",
  });
  private readonly metricsEl = getRequiredElement("live-metrics", HTMLElement);
  private readonly statusEl = getRequiredElement("crowd-status", HTMLElement);
  private readonly countSelect: UiSelectHandle;
  private entityCount: number;
  private prevBuffer: Float32Array;
  private currBuffer: Float32Array;
  private renderBuffer: Float32Array;
  private requestCounter = 0;
  private framesSinceConfig = 0;
  private poolAllocsAfterWarmup = 0;
  private disposed = false;
  private liveRafId = 0;
  private readonly pendingSteps = new Map<number, PendingStep>();

  constructor(view: InstancedPoolView, initialCount: number) {
    this.view = view;
    this.entityCount = initialCount;
    this.prevBuffer = allocateTransformBuffer(initialCount);
    this.currBuffer = allocateTransformBuffer(initialCount);
    this.renderBuffer = allocateTransformBuffer(initialCount);
    const slot = getRequiredElement("entity-count-slot", HTMLElement);
    const initialOption = ENTITY_COUNT_OPTIONS.some((opt) => opt.value === String(initialCount))
      ? String(initialCount)
      : String(DEFAULT_ENTITY_COUNT);
    this.countSelect = createUiSelect(document, {
      id: "entity-count",
      ariaLabel: "Entities",
      options: ENTITY_COUNT_OPTIONS,
      initialValue: initialOption,
      onChange: (value) => {
        const parsed = Number.parseInt(value, 10);
        if (Number.isFinite(parsed) && parsed > 0) {
          this.applyEntityCount(parsed);
        }
      },
    });
    slot.replaceChildren(this.countSelect.element);

    this.worker.addEventListener("message", (event: MessageEvent<CrowdWorkerEvent>) => {
      settleWorkerEvent(event.data, this.pendingSteps, (message) => {
        window.crowdBenchmarkError = reportCrowdError(this.statusEl, message);
      });
    });

    this.applyEntityCount(initialCount);
    this.statusEl.textContent = "running";
    this.scheduleFrame();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.liveRafId);
    this.worker.terminate();
    this.view.dispose();
  }

  private post(message: CrowdWorkerCommand, transfer?: Transferable[]): void {
    if (transfer !== undefined) {
      this.worker.postMessage(message, transfer);
      return;
    }
    this.worker.postMessage(message);
  }

  private applyEntityCount(count: number): void {
    this.entityCount = count;
    this.framesSinceConfig = 0;
    this.poolAllocsAfterWarmup = 0;
    this.prevBuffer = allocateTransformBuffer(count);
    this.currBuffer = allocateTransformBuffer(count);
    this.renderBuffer = allocateTransformBuffer(count);
    this.view.setEntityCount(count);
    this.post({ type: "configure", entityCount: count });
  }

  private storeTransferableBuffer(buffer: ArrayBuffer, expectedBytes: number): void {
    const evicted = this.prevBuffer;
    this.prevBuffer = this.currBuffer;
    this.currBuffer = new Float32Array(buffer);
    if (evicted.buffer instanceof ArrayBuffer && evicted.buffer.byteLength === expectedBytes) {
      this.post({ type: "return-buffer", buffer: evicted.buffer }, [evicted.buffer]);
    }
  }

  private commitFrame(
    event: CrowdWorkerFrameEvent,
    expectedCount: number,
    frameStart: number,
    roundTripMs: number,
  ): void {
    const transferredBytes = event.buffer.byteLength;
    this.storeTransferableBuffer(event.buffer, transferredBytes);
    this.framesSinceConfig += 1;
    if (this.framesSinceConfig > WARMUP_FRAMES && event.poolAllocated) {
      this.poolAllocsAfterWarmup += 1;
    }

    interpolateTransformBuffers(
      this.prevBuffer,
      this.currBuffer,
      expectedCount,
      0.5,
      this.renderBuffer,
    );
    this.view.applyTransformBuffer(this.renderBuffer, expectedCount);
    const viewStats = this.view.getStats();
    const stats: CrowdBenchmarkStats = {
      backend: viewStats.backend,
      entityCount: expectedCount,
      frameCount: this.framesSinceConfig,
      frameMs: performance.now() - frameStart,
      roundTripMs,
      workerStepMs: event.workerStepMs,
      renderCpuMs: viewStats.lastRenderCpuMs,
      drawCalls: viewStats.drawCalls,
      triangles: viewStats.triangles,
      transferredBytes,
      poolAllocsAfterWarmup: this.poolAllocsAfterWarmup,
    };
    window.crowdBenchmarkStats = stats;
    renderLiveMetrics(this.metricsEl, stats);
  }

  private async stepAndRender(): Promise<void> {
    const frameStart = performance.now();
    this.requestCounter += 1;
    const requestId = this.requestCounter;
    const sentAt = performance.now();
    const event = await new Promise<CrowdWorkerFrameEvent>((resolve, reject) => {
      this.pendingSteps.set(requestId, { resolve, reject });
      this.post({ type: "step", requestId });
    });
    const roundTripMs = performance.now() - sentAt;

    const expectedCount = this.entityCount;
    const expectedBytes = expectedCount * BYTES_PER_ENTITY_FLOAT32;
    if (event.count !== expectedCount || event.buffer.byteLength !== expectedBytes) {
      return;
    }
    this.commitFrame(event, expectedCount, frameStart, roundTripMs);
  }

  private scheduleFrame(): void {
    this.liveRafId = requestAnimationFrame(() => {
      if (this.disposed) {
        return;
      }
      void this.stepAndRender()
        .catch((error: unknown) => {
          window.crowdBenchmarkError = reportCrowdError(this.statusEl, error);
        })
        .finally(() => {
          this.scheduleFrame();
        });
    });
  }
}

async function boot(): Promise<void> {
  await ensureUiSelectRegistered();
  const initialCount = parseInitialEntityCount(window.location.search, DEFAULT_ENTITY_COUNT);
  const canvas = getRequiredElement("crowd-canvas", HTMLCanvasElement);
  const { createInstancedPoolView } = await import("@greyboxed/render-three");
  const view = await createInstancedPoolView({ canvas, entityCount: initialCount });
  const resize = (): void => {
    const rect = canvas.getBoundingClientRect();
    view.resize(Math.max(1, Math.floor(rect.width)), Math.max(1, Math.floor(rect.height)));
  };
  resize();
  window.addEventListener("resize", resize);
  const controller = new CrowdBenchmarkController(view, initialCount);
  window.addEventListener("beforeunload", () => controller.dispose());
}

boot().catch((error: unknown) => {
  window.crowdBenchmarkError = toErrorMessage(error);
});
