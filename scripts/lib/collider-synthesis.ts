import type { Document, NodeIO } from "@gltf-transform/core";
import { simplify, weld } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";
import type { AssetSidecarMetadata, ColliderMode } from "./art-bible.ts";
import {
  attachNodeToDefaultScene,
  collectVisualWorldTriangles,
  computeVisualBounds,
  createBoxColliderMesh,
  inspectDocument,
  isColliderNode,
} from "./gltf-geometry.ts";

function removeColliderNodes(doc: Document): void {
  for (const node of doc.getRoot().listNodes()) {
    if (isColliderNode(node)) {
      node.dispose();
    }
  }
}

export async function synthesizeCollider(
  doc: Document,
  mode: ColliderMode,
  maxColliderTriangles: number,
  io: NodeIO,
): Promise<void> {
  if (mode === "preserve") return;
  removeColliderNodes(doc);
  if (mode === "none") return;

  const bounds = computeVisualBounds(doc);
  if (bounds === null) return;

  if (mode === "box") {
    const mesh = createBoxColliderMesh(doc, bounds);
    const node = doc
      .createNode("collider")
      .setMesh(mesh)
      .setExtras({
        collider: true,
        colliderShape: "box",
        halfExtents: { x: bounds.size.x / 2, y: bounds.size.y / 2, z: bounds.size.z / 2 },
        center: bounds.center,
      });
    attachNodeToDefaultScene(doc, node);
    return;
  }

  const clone = await io.readBinary(await io.writeBinary(doc));
  const metrics = inspectDocument(clone);
  if (metrics.visualTriangles > maxColliderTriangles && metrics.visualTriangles > 0) {
    const ratio = Math.max(0.05, Math.min(1, maxColliderTriangles / metrics.visualTriangles));
    await clone.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.05 }));
  }

  const { positions, indices } = collectVisualWorldTriangles(clone);
  if (positions.length >= 9 && indices.length >= 3) {
    const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer("collider_trimesh");
    const posAcc = doc
      .createAccessor("collider_tri_pos")
      .setType("VEC3")
      .setArray(new Float32Array(positions))
      .setBuffer(buffer);
    const idxAcc = doc
      .createAccessor("collider_tri_idx")
      .setType("SCALAR")
      .setArray(new Uint32Array(indices))
      .setBuffer(buffer);
    const triMesh = doc
      .createMesh("collider_trimesh_mesh")
      .addPrimitive(doc.createPrimitive().setAttribute("POSITION", posAcc).setIndices(idxAcc));
    const node = doc.createNode("collider").setMesh(triMesh).setExtras({
      collider: true,
      colliderShape: "trimesh",
    });
    attachNodeToDefaultScene(doc, node);
  }
}

export function injectSpawns(doc: Document, metadata?: AssetSidecarMetadata): void {
  for (const [index, spawn] of (metadata?.spawns ?? []).entries()) {
    const node = doc
      .createNode(spawn.name ?? `spawn_${index}`)
      .setTranslation([spawn.x, spawn.y, spawn.z])
      .setExtras({ playerSpawn: true });
    attachNodeToDefaultScene(doc, node);
  }
}
