import {
  DEFAULT_LEVEL_CONFIG,
  entityId,
  type LevelConfig,
  meters,
  vec3Meters,
} from "@greyboxed/contracts";
import { Mesh, MeshBasicMaterial } from "three";
import { describe, expect, it, vi } from "vitest";
import { ThreeSceneView } from "../src";

describe("ThreeSceneView trigger volume indicators", () => {
  it("renders translucent meshes for box, sphere, and capsule triggers, skips trimesh, and disposes them cleanly", () => {
    const level: LevelConfig = {
      ...DEFAULT_LEVEL_CONFIG,
      triggerVolumes: [
        {
          id: entityId("goal-vol"),
          kind: "goal",
          position: vec3Meters(0, 1, -2),
          rotation: { x: 0, y: 0, z: 0, w: 1 },
          collider: { shape: "box", halfExtents: vec3Meters(1, 1, 1) },
        },
        {
          id: entityId("hazard-vol"),
          kind: "hazard",
          position: vec3Meters(4, 1, -2),
          rotation: { x: 0, y: 0, z: 0, w: 1 },
          collider: { shape: "sphere", radius: meters(1.2) },
        },
        {
          id: entityId("checkpoint-vol"),
          kind: "checkpoint",
          position: vec3Meters(-4, 1, -2),
          rotation: { x: 0, y: 0, z: 0, w: 1 },
          collider: { shape: "capsule", halfHeight: meters(0.5), radius: meters(0.6) },
        },
        {
          id: entityId("trimesh-vol"),
          kind: "goal",
          position: vec3Meters(0, 0, -5),
          rotation: { x: 0, y: 0, z: 0, w: 1 },
          collider: {
            shape: "trimesh",
            vertices: [0, 0, 0, 1, 0, 0, 0, 1, 0],
            indices: [0, 1, 2],
          },
        },
      ],
    };

    const view = new ThreeSceneView(level);
    const triggerMeshes: Mesh[] = [];
    view.scene.traverse((obj) => {
      if (obj instanceof Mesh && obj.material instanceof MeshBasicMaterial) {
        triggerMeshes.push(obj);
      }
    });
    expect(triggerMeshes).toHaveLength(3);

    const colors = triggerMeshes.map((mesh) =>
      mesh.material instanceof MeshBasicMaterial ? mesh.material.color.getHex() : -1,
    );
    expect(colors).toEqual([0x10b981, 0xef4444, 0x38bdf8]);
    for (const mesh of triggerMeshes) {
      expect(mesh.material).toBeInstanceOf(MeshBasicMaterial);
      if (mesh.material instanceof MeshBasicMaterial) {
        expect(mesh.material.transparent).toBe(true);
        expect(mesh.material.depthWrite).toBe(false);
        expect(mesh.material.opacity).toBeCloseTo(0.28, 5);
      }
    }

    const disposeSpies = triggerMeshes.map((mesh) => ({
      geo: vi.spyOn(mesh.geometry, "dispose"),
      mat: vi.spyOn(
        mesh.material instanceof MeshBasicMaterial ? mesh.material : new MeshBasicMaterial(),
        "dispose",
      ),
    }));
    view.dispose();
    for (const spy of disposeSpies) {
      expect(spy.geo).toHaveBeenCalledTimes(1);
      expect(spy.mat).toHaveBeenCalledTimes(1);
    }
  });
});
