import type { ColliderShapeSpec, EntitySnapshot, VisualSpec } from "@greyboxed/contracts";
import { BoxGeometry, CapsuleGeometry, Mesh, MeshStandardMaterial, SphereGeometry } from "three";
import type { GlbSceneLoader } from "./asset-loader";
import { createGlbVisual, type ManagedVisual } from "./glb-visual";

export type { ManagedVisual };

export function buildPrimitiveGeometry(
  spec:
    | Exclude<VisualSpec, { readonly shape: "glb" }>
    | Exclude<ColliderShapeSpec, { readonly shape: "trimesh" }>,
): BoxGeometry | SphereGeometry | CapsuleGeometry {
  if (spec.shape === "box") {
    return new BoxGeometry(spec.halfExtents.x * 2, spec.halfExtents.y * 2, spec.halfExtents.z * 2);
  }
  if (spec.shape === "sphere") {
    return new SphereGeometry(spec.radius, 20, 16);
  }
  return new CapsuleGeometry(spec.radius, spec.halfHeight * 2, 8, 16);
}

function createPrimitiveMesh(spec: Exclude<VisualSpec, { readonly shape: "glb" }>): ManagedVisual {
  const geometry = buildPrimitiveGeometry(spec);

  const material = new MeshStandardMaterial({
    color: spec.colorHex,
    roughness: 0.45,
    metalness: 0.12,
  });
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return {
    root: mesh,
    highlightMaterial: material,
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}

export function applyEntityTransform(visual: ManagedVisual, entity: EntitySnapshot): void {
  visual.root.position.set(entity.position.x, entity.position.y, entity.position.z);
  visual.root.quaternion.set(
    entity.rotation.x,
    entity.rotation.y,
    entity.rotation.z,
    entity.rotation.w,
  );
}


export function createVisual(spec: VisualSpec, loader: GlbSceneLoader): ManagedVisual {
  if (spec.shape === "glb") {
    return createGlbVisual(spec, loader);
  }
  return createPrimitiveMesh(spec);
}
