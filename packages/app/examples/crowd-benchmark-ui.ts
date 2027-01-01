import type { CrowdWorkerEvent, CrowdWorkerFrameEvent } from "./crowd-benchmark-protocol";

export interface PendingStep {
  readonly resolve: (event: CrowdWorkerFrameEvent) => void;
  readonly reject: (error: Error) => void;
}

export interface CrowdBenchmarkStats {
  readonly backend: string;
  readonly entityCount: number;
  readonly frameCount: number;
  readonly frameMs: number;
  readonly roundTripMs: number;
  readonly workerStepMs: number;
  readonly renderCpuMs: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly transferredBytes: number;
  readonly poolAllocsAfterWarmup: number;
}

function takePendingStep(
  pendingSteps: Map<number, PendingStep>,
  requestId: number | null,
): PendingStep | undefined {
  if (requestId === null) {
    return undefined;
  }
  const pending = pendingSteps.get(requestId);
  if (pending !== undefined) {
    pendingSteps.delete(requestId);
  }
  return pending;
}

export function settleWorkerEvent(
  event: CrowdWorkerEvent,
  pendingSteps: Map<number, PendingStep>,
  onUnhandledError: (message: string) => void,
): void {
  const pending = takePendingStep(pendingSteps, event.requestId);
  if (event.type === "error") {
    if (pending !== undefined) {
      pending.reject(new Error(event.message));
      return;
    }
    onUnhandledError(event.message);
    return;
  }
  pending?.resolve(event);
}

function isValidEntityCount(value: number): boolean {
  return Number.isFinite(value) && value > 0 && value <= 10_000;
}

export function parseInitialEntityCount(search: string, fallback: number): number {
  const raw = new URLSearchParams(search).get("count");
  if (raw === null) {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  return isValidEntityCount(parsed) ? parsed : fallback;
}

export function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function reportCrowdError(statusEl: HTMLElement, error: unknown): string {
  const message = toErrorMessage(error);
  statusEl.textContent = `error: ${message}`;
  return message;
}

export function getRequiredElement<T extends HTMLElement>(id: string, ctor: new () => T): T {
  const el = document.getElementById(id);
  if (!(el instanceof ctor)) {
    throw new Error(`Missing required element #${id}`);
  }
  return el;
}

function formatMs(value: number): string {
  return `${value.toFixed(2)} ms`;
}

export function renderLiveMetrics(el: HTMLElement, stats: CrowdBenchmarkStats): void {
  el.textContent = [
    `backend: ${stats.backend}`,
    `entities: ${String(stats.entityCount)}`,
    `frame: ${formatMs(stats.frameMs)}`,
    `RTT: ${formatMs(stats.roundTripMs)}`,
    `worker: ${formatMs(stats.workerStepMs)}`,
    `render CPU: ${formatMs(stats.renderCpuMs)}`,
    `drawCalls: ${String(stats.drawCalls)}`,
    `triangles: ${String(stats.triangles)}`,
    `bytes/frame: ${String(stats.transferredBytes)}`,
    `poolAllocs(post-warmup): ${String(stats.poolAllocsAfterWarmup)}`,
  ].join(" | ");
}
