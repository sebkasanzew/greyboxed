import type { VisualSpec } from "@greyboxed/contracts";
import {
  BoxGeometry,
  CapsuleGeometry,
  Group,
  Material,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  SphereGeometry,
} from "three";
import type { GlbSceneLoader } from "./asset-loader";

export interface ManagedVisual {
  readonly root: Object3D;
  readonly highlightMaterial?: MeshStandardMaterial;
  dispose(): void;
}

function disposeObjectTree(root: Object3D): void {
  root.traverse((node) => {
    if (node instanceof Mesh) {
      node.geometry.dispose();
      if (Array.isArray(node.material)) {
        for (const mat of node.material) {
          if (mat instanceof Material) {
            mat.dispose();
          }
        }
      } else if (node.material instanceof Material) {
        node.material.dispose();
      }
    }
  });
}

function createPrimitiveMesh(spec: Exclude<VisualSpec, { readonly shape: "glb" }>): ManagedVisual {
  const geometry =
    spec.shape === "box"
      ? new BoxGeometry(spec.halfExtents.x * 2, spec.halfExtents.y * 2, spec.halfExtents.z * 2)
      : spec.shape === "sphere"
        ? new SphereGeometry(spec.radius, 20, 16)
        : new CapsuleGeometry(spec.radius, spec.halfHeight * 2, 8, 16);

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

function createGlbVisual(
  spec: Extract<VisualSpec, { readonly shape: "glb" }>,
  loader: GlbSceneLoader,
): ManagedVisual {
  const container = new Group();
  container.scale.set(spec.scale.x, spec.scale.y, spec.scale.z);
  let disposed = false;

  loader
    .loadScene(spec.url)
    .then((loadedScene) => {
      if (disposed) {
        disposeObjectTree(loadedScene);
        return;
      }
      loadedScene.traverse((child) => {
        if (child instanceof Mesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      container.add(loadedScene);
    })
    .catch(() => {
      // Missing runtime asset leaves empty group without crashing the render loop
    });

  return {
    root: container,
    dispose(): void {
      disposed = true;
      disposeObjectTree(container);
      container.clear();
    },
  };
}

export function createVisual(spec: VisualSpec, loader: GlbSceneLoader): ManagedVisual {
  if (spec.shape === "glb") {
    return createGlbVisual(spec, loader);
  }
  return createPrimitiveMesh(spec);
}
