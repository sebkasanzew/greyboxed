import { allocateTransformBuffer, TRANSFORM_STRIDE } from "@greyboxed/contracts";
import type { CrowdWorkerCommand, CrowdWorkerEvent } from "./crowd-benchmark-protocol";

const STEP_DT = 1 / 60;
const ARENA_HALF_EXTENT = 18;
const POOL_SIZE = 3;

let entityCount = 2000;
let simTime = 0;
let state = allocateTransformBuffer(entityCount);
let phases = new Float32Array(entityCount);
let radii = new Float32Array(entityCount);
let speeds = new Float32Array(entityCount);
let freeBuffers: ArrayBuffer[] = [];

function readF32(buffer: Float32Array, index: number, fallback = 0): number {
  return buffer[index] ?? fallback;
}

function nextSeededUnit(seedState: number): { readonly next: number; readonly value: number } {
  const next = (Math.imul(seedState, 1664525) + 1013904223) >>> 0;
  return { next, value: next / 0x1_0000_0000 };
}

function initSimulation(count: number): void {
  entityCount = count;
  simTime = 0;
  state = allocateTransformBuffer(count);
  phases = new Float32Array(count);
  radii = new Float32Array(count);
  speeds = new Float32Array(count);

  let rng = 0x51a7_c0de;
  for (let i = 0; i < count; i += 1) {
    const r0 = nextSeededUnit(rng);
    const r1 = nextSeededUnit(r0.next);
    const r2 = nextSeededUnit(r1.next);
    rng = r2.next;
    phases[i] = r0.value * Math.PI * 2;
    radii[i] = 3 + r1.value * (ARENA_HALF_EXTENT - 3);
    speeds[i] = 0.45 + r2.value * 1.15;
  }

  freeBuffers = [];
  const byteLength = count * TRANSFORM_STRIDE * Float32Array.BYTES_PER_ELEMENT;
  for (let i = 0; i < POOL_SIZE; i += 1) {
    freeBuffers.push(new ArrayBuffer(byteLength));
  }
  advanceSimulation();
}

function advanceSimulation(): void {
  simTime += STEP_DT;
  for (let i = 0; i < entityCount; i += 1) {
    const phase = readF32(phases, i);
    const radius = readF32(radii, i, 6);
    const speed = readF32(speeds, i, 1);
    const angle = phase + simTime * speed;
    const bouncePhase = phase * 1.7 + simTime * (2.2 + speed * 0.8);
    const halfYaw = (angle + Math.PI * 0.5) * 0.5;
    const base = i * TRANSFORM_STRIDE;

    state[base] = Math.cos(angle) * radius;
    state[base + 1] = 0.65 + Math.abs(Math.sin(bouncePhase)) * 5.2;
    state[base + 2] = Math.sin(angle) * radius;
    state[base + 3] = -Math.sin(angle) * radius * speed;
    state[base + 4] = Math.cos(bouncePhase) * 5.2;
    state[base + 5] = Math.cos(angle) * radius * speed;
    state[base + 6] = 0;
    state[base + 7] = Math.sin(halfYaw);
    state[base + 8] = 0;
    state[base + 9] = Math.cos(halfYaw);
  }
}

function acquireTransferBuffer(requiredBytes: number): {
  readonly buffer: ArrayBuffer;
  readonly poolAllocated: boolean;
} {
  const pooled = freeBuffers.pop();
  if (pooled !== undefined && pooled.byteLength === requiredBytes) {
    return { buffer: pooled, poolAllocated: false };
  }
  return { buffer: new ArrayBuffer(requiredBytes), poolAllocated: true };
}

function handleStep(requestId: number): void {
  const startMs = performance.now();
  advanceSimulation();

  const requiredBytes = entityCount * TRANSFORM_STRIDE * Float32Array.BYTES_PER_ELEMENT;
  const { buffer, poolAllocated } = acquireTransferBuffer(requiredBytes);
  new Float32Array(buffer).set(state);
  const message: CrowdWorkerEvent = {
    type: "frame-transferable",
    requestId,
    count: entityCount,
    buffer,
    poolAllocated,
    workerStepMs: performance.now() - startMs,
  };
  postMessage(message, [buffer]);
}

function returnBuffer(buffer: ArrayBuffer): void {
  const requiredBytes = entityCount * TRANSFORM_STRIDE * Float32Array.BYTES_PER_ELEMENT;
  if (buffer.byteLength === requiredBytes && freeBuffers.length < POOL_SIZE + 1) {
    freeBuffers.push(buffer);
  }
}

function handleConfigure(entityCountNext: number): void {
  if (entityCountNext !== entityCount) {
    initSimulation(entityCountNext);
  }
}

function handleCommand(message: CrowdWorkerCommand): void {
  const handlers: { readonly [K in CrowdWorkerCommand["type"]]: () => void } = {
    configure: () => {
      if (message.type === "configure") {
        handleConfigure(message.entityCount);
      }
    },
    reset: () => initSimulation(entityCount),
    "return-buffer": () => {
      if (message.type === "return-buffer") {
        returnBuffer(message.buffer);
      }
    },
    step: () => {
      if (message.type === "step") {
        handleStep(message.requestId);
      }
    },
  };
  handlers[message.type]();
}

function readFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function readRequestId(data: unknown): number | null {
  if (typeof data !== "object" || data === null) {
    return null;
  }
  return "requestId" in data ? readFiniteNumber(data.requestId) : null;
}

function toWorkerErrorEvent(error: unknown, data: unknown): CrowdWorkerEvent {
  return {
    type: "error",
    requestId: readRequestId(data),
    message: error instanceof Error ? error.message : String(error),
  };
}

initSimulation(entityCount);

addEventListener("message", (event: MessageEvent<CrowdWorkerCommand>) => {
  try {
    handleCommand(event.data);
  } catch (error: unknown) {
    postMessage(toWorkerErrorEvent(error, event.data));
  }
});
