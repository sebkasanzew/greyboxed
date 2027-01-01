import {
  allocateTransformBuffer,
  radians,
  TRANSFORM_STRIDE,
  yawToQuat,
} from "@greyboxed/contracts";
import { DynamicDrawUsage, Matrix4, Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { InstancedEntityPool } from "../src/instanced-entity-pool";

describe("InstancedEntityPool", () => {
  it("applies stride-10 transform buffers to a dynamic InstancedMesh", () => {
    const buffer = allocateTransformBuffer(3);
    const q = yawToQuat(radians(Math.PI / 3));
    buffer[0] = 2;
    buffer[1] = 4;
    buffer[2] = -6;
    buffer[6] = q.x;
    buffer[7] = q.y;
    buffer[8] = q.z;
    buffer[9] = q.w;

    buffer[TRANSFORM_STRIDE] = -3;
    buffer[TRANSFORM_STRIDE + 1] = 1;
    buffer[TRANSFORM_STRIDE + 2] = 5;
    buffer[TRANSFORM_STRIDE + 9] = 1;

    const pool = new InstancedEntityPool({ capacity: 3 });
    expect(pool.capacity).toBe(3);
    expect(pool.instancedMesh.instanceMatrix.usage).toBe(DynamicDrawUsage);
    expect(pool.instancedMesh.frustumCulled).toBe(false);
    expect(pool.group.children).toContain(pool.instancedMesh);

    const applied = pool.applyTransformBuffer(buffer, 2);
    expect(applied).toBe(2);
    expect(pool.instancedMesh.count).toBe(2);

    const matrix = new Matrix4();
    const pos = new Vector3();
    const quat = new Quaternion();
    const scale = new Vector3();
    pool.instancedMesh.getMatrixAt(0, matrix);
    matrix.decompose(pos, quat, scale);
    expect(pos.x).toBeCloseTo(2, 5);
    expect(pos.y).toBeCloseTo(4, 5);
    expect(pos.z).toBeCloseTo(-6, 5);
    expect(quat.y).toBeCloseTo(q.y, 5);
    expect(quat.w).toBeCloseTo(q.w, 5);

    pool.setCapacity(5);
    expect(pool.capacity).toBe(5);
    expect(pool.group.children).toHaveLength(1);
    expect(pool.group.children).toContain(pool.instancedMesh);

    pool.dispose();
    expect(pool.group.children).toHaveLength(0);
  });

  it("clamps requested count to buffer size and pool capacity", () => {
    const buffer = allocateTransformBuffer(2);
    const pool = new InstancedEntityPool({ capacity: 4 });
    expect(pool.applyTransformBuffer(buffer, 10)).toBe(2);
    expect(pool.instancedMesh.count).toBe(2);

    pool.setCapacity(1);
    expect(pool.applyTransformBuffer(buffer, 2)).toBe(1);
    expect(pool.instancedMesh.count).toBe(1);
    pool.dispose();
  });

  it("rejects negative and non-integer capacities while allowing zero", () => {
    const invalidCounts = [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const capacity of invalidCounts) {
      expect(() => new InstancedEntityPool({ capacity })).toThrow(RangeError);
    }

    const pool = new InstancedEntityPool({ capacity: 0 });
    expect(pool.instancedMesh.count).toBe(0);
    expect(() => pool.setCapacity(-3)).toThrow(RangeError);
    expect(pool.capacity).toBe(0);
    pool.dispose();
  });
});
