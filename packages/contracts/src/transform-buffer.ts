import type { EntitySnapshot } from "./snapshot";
import type { Quat } from "./units";

/**
 * Packed transform layout per entity:
 * `[px, py, pz, vx, vy, vz, qx, qy, qz, qw]`.
 */
export const TRANSFORM_STRIDE = 10;

const MIN_QUAT_NORM_SQ = 1e-12;

export interface PlainVec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface TransformSource {
  readonly position: PlainVec3;
  readonly velocity: PlainVec3;
  readonly rotation: Quat;
}

function readNum(buffer: Float32Array, index: number): number {
  return buffer[index] ?? 0;
}

function assertEntityCount(entityCount: number): void {
  if (!Number.isInteger(entityCount) || entityCount < 0 || !Number.isSafeInteger(entityCount)) {
    throw new RangeError(
      `entityCount must be a non-negative safe integer, received ${String(entityCount)}`,
    );
  }
}

function assertBufferCapacity(buffer: Float32Array, requiredLength: number, label: string): void {
  if (buffer.length < requiredLength) {
    throw new RangeError(
      `${label} length ${String(buffer.length)} is smaller than required ${String(requiredLength)}`,
    );
  }
}

/** Allocates a stride-10 `Float32Array` transform buffer sized for `entityCount` entities. */
export function allocateTransformBuffer(entityCount: number): Float32Array {
  assertEntityCount(entityCount);
  return new Float32Array(entityCount * TRANSFORM_STRIDE);
}

/** Packs entity positions, velocities, and rotations into a stride-10 `Float32Array` and returns the entity count. */
export function packTransformsToFloat32(
  entities: readonly TransformSource[],
  out: Float32Array,
): number {
  const count = entities.length;
  assertBufferCapacity(out, count * TRANSFORM_STRIDE, "out");
  for (let i = 0; i < count; i += 1) {
    const entity = entities[i];
    if (entity === undefined) {
      continue;
    }
    const base = i * TRANSFORM_STRIDE;
    out[base] = entity.position.x;
    out[base + 1] = entity.position.y;
    out[base + 2] = entity.position.z;
    out[base + 3] = entity.velocity.x;
    out[base + 4] = entity.velocity.y;
    out[base + 5] = entity.velocity.z;
    out[base + 6] = entity.rotation.x;
    out[base + 7] = entity.rotation.y;
    out[base + 8] = entity.rotation.z;
    out[base + 9] = entity.rotation.w;
  }
  return count;
}

/** Packs {@link EntitySnapshot} transforms into a stride-10 `Float32Array` and returns the entity count. */
export function packSnapshotsToFloat32(
  entities: readonly EntitySnapshot[],
  out: Float32Array,
): number {
  return packTransformsToFloat32(entities, out);
}

function interpolateLinear6(
  prev: Float32Array,
  curr: Float32Array,
  base: number,
  alpha: number,
  out: Float32Array,
): void {
  for (let offset = 0; offset < 6; offset += 1) {
    const idx = base + offset;
    const start = readNum(prev, idx);
    out[idx] = start + (readNum(curr, idx) - start) * alpha;
  }
}

function interpolateQuatShortestArc(
  prev: Float32Array,
  curr: Float32Array,
  base: number,
  alpha: number,
  out: Float32Array,
): void {
  const ax = readNum(prev, base + 6);
  const ay = readNum(prev, base + 7);
  const az = readNum(prev, base + 8);
  const aw = readNum(prev, base + 9);

  const bx = readNum(curr, base + 6);
  const by = readNum(curr, base + 7);
  const bz = readNum(curr, base + 8);
  const bw = readNum(curr, base + 9);

  const sign = ax * bx + ay * by + az * bz + aw * bw < 0 ? -1 : 1;
  const rx = ax + (bx * sign - ax) * alpha;
  const ry = ay + (by * sign - ay) * alpha;
  const rz = az + (bz * sign - az) * alpha;
  const rw = aw + (bw * sign - aw) * alpha;

  const normSq = rx * rx + ry * ry + rz * rz + rw * rw;
  if (normSq < MIN_QUAT_NORM_SQ) {
    out[base + 6] = 0;
    out[base + 7] = 0;
    out[base + 8] = 0;
    out[base + 9] = 1;
    return;
  }
  const invNorm = 1 / Math.sqrt(normSq);
  out[base + 6] = rx * invNorm;
  out[base + 7] = ry * invNorm;
  out[base + 8] = rz * invNorm;
  out[base + 9] = rw * invNorm;
}

/**
 * Zero-allocation interpolation between two stride-10 transform buffers:
 * linear interpolation for position and velocity, shortest-arc normalized nlerp
 * for orientation quaternions, written directly into `out`.
 */
export function interpolateTransformBuffers(
  prev: Float32Array,
  curr: Float32Array,
  count: number,
  alpha: number,
  out: Float32Array,
): void {
  assertEntityCount(count);
  const required = count * TRANSFORM_STRIDE;
  assertBufferCapacity(prev, required, "prev");
  assertBufferCapacity(curr, required, "curr");
  assertBufferCapacity(out, required, "out");

  for (let i = 0; i < count; i += 1) {
    const base = i * TRANSFORM_STRIDE;
    interpolateLinear6(prev, curr, base, alpha, out);
    interpolateQuatShortestArc(prev, curr, base, alpha, out);
  }
}
