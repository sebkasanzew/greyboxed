import { TRANSFORM_STRIDE } from "@greyboxed/contracts";
import {
  BoxGeometry,
  type BufferGeometry,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from "three";

const DEFAULT_ENTITY_COLOR_HEX = 0x38bdf8;
const DEFAULT_BOX_SIZE = 0.65;

function readNum(buffer: Float32Array, index: number): number {
  return buffer[index] ?? 0;
}

function readQuatW(buffer: Float32Array, index: number): number {
  return buffer[index] ?? 1;
}

function validateCapacity(capacity: number): void {
  if (!Number.isInteger(capacity) || capacity < 0 || !Number.isSafeInteger(capacity)) {
    throw new RangeError(
      `InstancedEntityPool capacity must be a non-negative safe integer, got ${String(capacity)}`,
    );
  }
}

export interface InstancedEntityPoolOptions {
  readonly capacity: number;
  readonly geometry?: BufferGeometry;
  readonly material?: Material;
}

/**
 * Reusable GPU-instanced entity pool driven by stride-10 Float32Array transform buffers
 * (`[px, py, pz, vx, vy, vz, qx, qy, qz, qw]`) with zero per-frame allocations.
 */
export class InstancedEntityPool {
  readonly group = new Group();
  private readonly geometry: BufferGeometry;
  private readonly material: Material;
  private readonly ownsGeometry: boolean;
  private readonly ownsMaterial: boolean;
  private readonly scratchPos = new Vector3();
  private readonly scratchQuat = new Quaternion();
  private readonly scratchScale = new Vector3(1, 1, 1);
  private readonly scratchMatrix = new Matrix4();
  private mesh: InstancedMesh;
  private poolCapacity: number;

  constructor(options: InstancedEntityPoolOptions) {
    validateCapacity(options.capacity);
    this.ownsGeometry = options.geometry === undefined;
    this.ownsMaterial = options.material === undefined;
    this.geometry =
      options.geometry ?? new BoxGeometry(DEFAULT_BOX_SIZE, DEFAULT_BOX_SIZE, DEFAULT_BOX_SIZE);
    this.material =
      options.material ??
      new MeshStandardMaterial({
        color: DEFAULT_ENTITY_COLOR_HEX,
        roughness: 0.42,
        metalness: 0.18,
      });
    this.poolCapacity = options.capacity;
    this.mesh = this.createInstancedMesh(options.capacity);
    this.group.add(this.mesh);
  }

  get instancedMesh(): InstancedMesh {
    return this.mesh;
  }

  get capacity(): number {
    return this.poolCapacity;
  }

  setCapacity(capacity: number): void {
    validateCapacity(capacity);
    if (capacity === this.poolCapacity) {
      return;
    }
    this.group.remove(this.mesh);
    this.mesh.dispose();
    this.poolCapacity = capacity;
    this.mesh = this.createInstancedMesh(capacity);
    this.group.add(this.mesh);
  }

  applyTransformBuffer(buffer: Float32Array, count: number): number {
    const maxEntities = Math.floor(buffer.length / TRANSFORM_STRIDE);
    const limit = Math.max(0, Math.min(count, this.poolCapacity, maxEntities));

    for (let i = 0; i < limit; i += 1) {
      const base = i * TRANSFORM_STRIDE;
      this.scratchPos.set(
        readNum(buffer, base),
        readNum(buffer, base + 1),
        readNum(buffer, base + 2),
      );
      this.scratchQuat.set(
        readNum(buffer, base + 6),
        readNum(buffer, base + 7),
        readNum(buffer, base + 8),
        readQuatW(buffer, base + 9),
      );
      this.scratchMatrix.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
      this.mesh.setMatrixAt(i, this.scratchMatrix);
    }

    this.mesh.count = limit;
    this.mesh.instanceMatrix.needsUpdate = true;
    return limit;
  }

  dispose(): void {
    this.group.remove(this.mesh);
    this.mesh.dispose();
    if (this.ownsGeometry) {
      this.geometry.dispose();
    }
    if (this.ownsMaterial) {
      this.material.dispose();
    }
  }

  private createInstancedMesh(capacity: number): InstancedMesh {
    const instanced = new InstancedMesh(this.geometry, this.material, Math.max(1, capacity));
    instanced.instanceMatrix.setUsage(DynamicDrawUsage);
    // Dynamic instances span the arena; skip static initial-sphere frustum culling.
    instanced.frustumCulled = false;
    instanced.count = capacity;
    return instanced;
  }
}
