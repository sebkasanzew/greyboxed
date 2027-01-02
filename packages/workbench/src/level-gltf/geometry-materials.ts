import type { Buffer, Document, Material, Mesh } from "@gltf-transform/core";

function srgbToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function colorHexToLinearRgb(colorHex: number): [number, number, number] {
  return [
    srgbToLinear((colorHex >> 16) & 0xff),
    srgbToLinear((colorHex >> 8) & 0xff),
    srgbToLinear(colorHex & 0xff),
  ];
}

export interface MaterialOptions {
  readonly alpha?: number;
  readonly roughness?: number;
  readonly emissiveFactor?: readonly [number, number, number];
  readonly doubleSided?: boolean;
}

function makeMaterialKey(
  colorHex: number,
  alpha: number,
  roughness: number,
  opts: MaterialOptions,
): string {
  const emissive = opts.emissiveFactor ? opts.emissiveFactor.join(",") : "";
  return `${colorHex}-${alpha}-${roughness}-${opts.doubleSided ?? false}-${emissive}`;
}

/** Deduplicating cache of glTF PBR materials keyed by color, alpha, roughness, and flags. */
export class MaterialPalette {
  private readonly doc: Document;
  private readonly cache = new Map<string, Material>();

  constructor(doc: Document) {
    this.doc = doc;
  }

  get(colorHex: number, options: MaterialOptions = {}): Material {
    const alpha = options.alpha ?? 1;
    const roughness = options.roughness ?? 0.72;
    const key = makeMaterialKey(colorHex, alpha, roughness, options);
    const existing = this.cache.get(key);
    if (existing !== undefined) return existing;

    const [r, g, b] = colorHexToLinearRgb(colorHex);
    const mat = this.doc
      .createMaterial(`mat_${colorHex.toString(16).padStart(6, "0")}`)
      .setBaseColorFactor([r, g, b, alpha])
      .setMetallicFactor(0.05)
      .setRoughnessFactor(roughness)
      .setDoubleSided(options.doubleSided ?? false);
    if (alpha < 1) mat.setAlphaMode("BLEND");
    if (options.emissiveFactor !== undefined) {
      mat.setEmissiveFactor([...options.emissiveFactor]);
    }
    this.cache.set(key, mat);
    return mat;
  }
}

export function finalizeMesh(
  doc: Document,
  buffer: Buffer,
  name: string,
  positions: Float32Array<ArrayBuffer>,
  normals: Float32Array<ArrayBuffer>,
  indices: Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer>,
  material: Material,
): Mesh {
  const posAcc = doc
    .createAccessor(`${name}_pos`)
    .setType("VEC3")
    .setArray(positions)
    .setBuffer(buffer);
  const normAcc = doc
    .createAccessor(`${name}_norm`)
    .setType("VEC3")
    .setArray(normals)
    .setBuffer(buffer);
  const idxAcc = doc
    .createAccessor(`${name}_idx`)
    .setType("SCALAR")
    .setArray(indices)
    .setBuffer(buffer);
  const prim = doc
    .createPrimitive()
    .setAttribute("POSITION", posAcc)
    .setAttribute("NORMAL", normAcc)
    .setIndices(idxAcc)
    .setMaterial(material);
  return doc.createMesh(name).addPrimitive(prim);
}
