import type { Buffer, Document, Material, Mesh } from "@gltf-transform/core";
import { finalizeMesh } from "./geometry-materials";

function readVec3(arr: readonly number[], vertexIndex: number): readonly [number, number, number] {
  const base = vertexIndex * 3;
  return [arr[base] ?? 0, arr[base + 1] ?? 0, arr[base + 2] ?? 0];
}

function accumulateNormal(
  normals: Float32Array,
  vertexIndex: number,
  nx: number,
  ny: number,
  nz: number,
): void {
  const base = vertexIndex * 3;
  normals[base] = (normals[base] ?? 0) + nx;
  normals[base + 1] = (normals[base + 1] ?? 0) + ny;
  normals[base + 2] = (normals[base + 2] ?? 0) + nz;
}

function addTriangleNormal(
  normals: Float32Array,
  vertices: readonly number[],
  a: number,
  b: number,
  c: number,
): void {
  const p0 = readVec3(vertices, a);
  const p1 = readVec3(vertices, b);
  const p2 = readVec3(vertices, c);
  const ax = p1[0] - p0[0];
  const ay = p1[1] - p0[1];
  const az = p1[2] - p0[2];
  const bx = p2[0] - p0[0];
  const by = p2[1] - p0[1];
  const bz = p2[2] - p0[2];
  const nx = ay * bz - az * by;
  const ny = az * bx - ax * bz;
  const nz = ax * by - ay * bx;
  accumulateNormal(normals, a, nx, ny, nz);
  accumulateNormal(normals, b, nx, ny, nz);
  accumulateNormal(normals, c, nx, ny, nz);
}

function computeVertexNormals(
  vertices: readonly number[],
  indices: readonly number[],
): Float32Array<ArrayBuffer> {
  const normals = new Float32Array(vertices.length);
  for (let i = 0; i + 2 < indices.length; i += 3) {
    addTriangleNormal(normals, vertices, indices[i] ?? 0, indices[i + 1] ?? 0, indices[i + 2] ?? 0);
  }
  for (let i = 0; i + 2 < normals.length; i += 3) {
    const [x, y, z] = readVec3(Array.from(normals), i / 3);
    const len = Math.hypot(x, y, z);
    normals[i] = len > 1e-8 ? x / len : 0;
    normals[i + 1] = len > 1e-8 ? y / len : 1;
    normals[i + 2] = len > 1e-8 ? z / len : 0;
  }
  return normals;
}

export function buildTrimeshMesh(
  doc: Document,
  buffer: Buffer,
  name: string,
  vertices: readonly number[],
  indices: readonly number[],
  material: Material,
): Mesh {
  const idxArr = vertices.length / 3 > 65_535 ? new Uint32Array(indices) : new Uint16Array(indices);
  return finalizeMesh(
    doc,
    buffer,
    name,
    new Float32Array(vertices),
    computeVertexNormals(vertices, indices),
    idxArr,
    material,
  );
}

export function buildSpawnBeaconMesh(
  doc: Document,
  buffer: Buffer,
  name: string,
  material: Material,
): Mesh {
  const ring: readonly (readonly [number, number, number])[] = [
    [0, 0, 0.4],
    [0.4, 0, 0],
    [0, 0, -0.4],
    [-0.4, 0, 0],
  ];
  const positions: number[] = [];
  const indices: number[] = [];
  const pushTri = (a: readonly number[], b: readonly number[], c: readonly number[]): void => {
    const base = positions.length / 3;
    positions.push(...a, ...b, ...c);
    indices.push(base, base + 1, base + 2);
  };
  for (let i = 0; i < 4; i += 1) {
    const a = ring[i] ?? [0, 0, 0.4];
    const b = ring[(i + 1) % 4] ?? [0.4, 0, 0];
    pushTri(a, b, [0, 0.85, 0]);
    pushTri(b, a, [0, -0.35, 0]);
  }
  return buildTrimeshMesh(doc, buffer, name, positions, indices, material);
}
