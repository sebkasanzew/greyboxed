import type { Document, Mesh, mat4, Node, Primitive } from "@gltf-transform/core";

interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

interface BoundingBox {
  readonly min: Vec3;
  readonly max: Vec3;
  readonly size: Vec3;
  readonly center: Vec3;
}

interface DocMetrics {
  readonly visualTriangles: number;
  readonly colliderTriangles: number;
  readonly visualDrawCalls: number;
  readonly materialCount: number;
  readonly textureCount: number;
  readonly maxTextureSize: number;
  readonly colliderNodes: readonly string[];
  readonly spawnNodes: readonly string[];
  readonly bounds: BoundingBox | null;
}

export function isSpawnNode(node: Node): boolean {
  const lower = node.getName().trim().toLowerCase();
  const extras = node.getExtras();
  return lower.startsWith("spawn") || Boolean(extras["playerSpawn"]);
}

export function isColliderNode(node: Node): boolean {
  const lower = node.getName().trim().toLowerCase();
  const extras = node.getExtras();
  return lower.includes("collider") || lower.includes("static") || Boolean(extras["collider"]);
}

function countPrimitiveTriangles(prim: Primitive): number {
  const indices = prim.getIndices();
  if (indices !== null) {
    return Math.floor(indices.getCount() / 3);
  }
  const position = prim.getAttribute("POSITION");
  return position === null ? 0 : Math.floor(position.getCount() / 3);
}

function transformPoint(m: mat4, x: number, y: number, z: number): [number, number, number] {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

export function appendPrimitiveIndices(
  prim: Primitive,
  indices: number[],
  offset: number,
  count: number,
): void {
  const arr = prim.getIndices()?.getArray();
  if (arr) {
    for (const v of arr) indices.push(offset + v);
    return;
  }
  for (let i = 0; i < count; i += 1) indices.push(offset + i);
}

function forEachVisualPrimitive(
  doc: Document,
  visitor: (prim: Primitive, worldMatrix: mat4) => void,
): void {
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (mesh === null || isColliderNode(node) || isSpawnNode(node)) {
      continue;
    }
    const worldMatrix = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      visitor(prim, worldMatrix);
    }
  }
}

function forEachVisualVertex(
  doc: Document,
  onVertex: (pt: readonly [number, number, number]) => void,
): boolean {
  let found = false;
  const vertex: [number, number, number] = [0, 0, 0];
  forEachVisualPrimitive(doc, (prim, worldMatrix) => {
    const pos = prim.getAttribute("POSITION");
    if (pos === null) return;
    const count = pos.getCount();
    for (let i = 0; i < count; i += 1) {
      pos.getElement(i, vertex);
      onVertex(transformPoint(worldMatrix, vertex[0], vertex[1], vertex[2]));
      found = true;
    }
  });
  return found;
}

export function collectVisualWorldTriangles(doc: Document): {
  readonly positions: number[];
  readonly indices: number[];
} {
  const positions: number[] = [];
  const indices: number[] = [];
  let offset = 0;
  forEachVisualPrimitive(doc, (prim) => {
    const pos = prim.getAttribute("POSITION");
    if (pos === null) return;
    const count = pos.getCount();
    appendPrimitiveIndices(prim, indices, offset, count);
    offset += count;
  });
  forEachVisualVertex(doc, (pt) => {
    positions.push(pt[0], pt[1], pt[2]);
  });
  return { positions, indices };
}

export function computeVisualBounds(doc: Document): BoundingBox | null {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const found = forEachVisualVertex(doc, (pt) => {
    min[0] = Math.min(min[0], pt[0]);
    min[1] = Math.min(min[1], pt[1]);
    min[2] = Math.min(min[2], pt[2]);
    max[0] = Math.max(max[0], pt[0]);
    max[1] = Math.max(max[1], pt[1]);
    max[2] = Math.max(max[2], pt[2]);
  });

  if (!found) return null;
  return {
    min: { x: min[0], y: min[1], z: min[2] },
    max: { x: max[0], y: max[1], z: max[2] },
    size: { x: max[0] - min[0], y: max[1] - min[1], z: max[2] - min[2] },
    center: { x: (min[0] + max[0]) / 2, y: (min[1] + max[1]) / 2, z: (min[2] + max[2]) / 2 },
  };
}

function measureMaxTextureSize(doc: Document): number {
  let maxTextureSize = 0;
  for (const texture of doc.getRoot().listTextures()) {
    const size = texture.getSize();
    if (size !== null) {
      maxTextureSize = Math.max(maxTextureSize, size[0], size[1]);
    }
  }
  return maxTextureSize;
}

export function inspectDocument(doc: Document): DocMetrics {
  let visualTriangles = 0;
  let colliderTriangles = 0;
  let visualDrawCalls = 0;
  const colliderNodes: string[] = [];
  const spawnNodes: string[] = [];

  for (const node of doc.getRoot().listNodes()) {
    if (isSpawnNode(node)) {
      spawnNodes.push(node.getName() || "spawn");
      continue;
    }
    const mesh = node.getMesh();
    if (mesh === null) continue;
    const isCollider = isColliderNode(node);
    if (isCollider) colliderNodes.push(node.getName() || "collider");
    const tris = mesh
      .listPrimitives()
      .reduce((sum, prim) => sum + countPrimitiveTriangles(prim), 0);
    if (isCollider) {
      colliderTriangles += tris;
    } else {
      visualTriangles += tris;
      visualDrawCalls += mesh.listPrimitives().length;
    }
  }

  return {
    visualTriangles,
    colliderTriangles,
    visualDrawCalls,
    materialCount: doc.getRoot().listMaterials().length,
    textureCount: doc.getRoot().listTextures().length,
    maxTextureSize: measureMaxTextureSize(doc),
    colliderNodes,
    spawnNodes,
    bounds: computeVisualBounds(doc),
  };
}

export function createBoxColliderMesh(doc: Document, bounds: BoundingBox): Mesh {
  const { min, max } = bounds;
  const positions = new Float32Array([
    min.x,
    min.y,
    min.z,
    max.x,
    min.y,
    min.z,
    max.x,
    max.y,
    min.z,
    min.x,
    max.y,
    min.z,
    min.x,
    min.y,
    max.z,
    max.x,
    min.y,
    max.z,
    max.x,
    max.y,
    max.z,
    min.x,
    max.y,
    max.z,
  ]);
  const indices = new Uint16Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 4, 7, 0, 7, 3, 1, 2,
    6, 1, 6, 5,
  ]);
  const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer("collider");
  const posAccessor = doc
    .createAccessor("collider_pos")
    .setType("VEC3")
    .setArray(positions)
    .setBuffer(buffer);
  const idxAccessor = doc
    .createAccessor("collider_idx")
    .setType("SCALAR")
    .setArray(indices)
    .setBuffer(buffer);
  const prim = doc.createPrimitive().setAttribute("POSITION", posAccessor).setIndices(idxAccessor);
  return doc.createMesh("collider_box_mesh").addPrimitive(prim);
}

export function attachNodeToDefaultScene(doc: Document, node: Node): void {
  const scene =
    doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0] ?? doc.createScene("Scene");
  doc.getRoot().setDefaultScene(scene);
  scene.addChild(node);
}
