import {
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Material,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  RingGeometry,
  type Scene,
} from "three";

export interface ManagedGizmo {
  readonly root: Group;
  dispose(): void;
}

export function createSpawnMarkerGizmo(): ManagedGizmo {
  const root = new Group();
  root.name = "editor-spawn-marker";

  const ringGeom = new RingGeometry(0.45, 0.62, 24);
  ringGeom.rotateX(-Math.PI / 2);
  const ringMat = new MeshBasicMaterial({ color: 0x22c55e, toneMapped: false, side: 2 });
  const ring = new Mesh(ringGeom, ringMat);
  ring.position.y = 0.04;

  const poleGeom = new CylinderGeometry(0.05, 0.05, 1.0, 12);
  const poleMat = new MeshBasicMaterial({ color: 0x4ade80, toneMapped: false });
  const pole = new Mesh(poleGeom, poleMat);
  pole.position.y = 0.5;

  const arrowGeom = new ConeGeometry(0.22, 0.45, 16);
  const arrowMat = new MeshBasicMaterial({ color: 0x4ade80, toneMapped: false });
  const arrow = new Mesh(arrowGeom, arrowMat);
  arrow.position.y = 1.2;

  root.add(ring, pole, arrow);

  return {
    root,
    dispose(): void {
      root.traverse((child) => {
        if (child instanceof Mesh) {
          child.geometry.dispose();
          if (child.material instanceof Material) {
            child.material.dispose();
          }
        }
      });
      root.clear();
    },
  };
}

export function tagObjectEntityId(root: Object3D, id: string): void {
  root.userData["entityId"] = id;
  root.traverse((child) => {
    child.userData["entityId"] = id;
  });
}

export function findEntityIdOnAncestors(node: Object3D | null): string | null {
  let cursor: Object3D | null = node;
  while (cursor !== null) {
    const value: unknown = cursor.userData["entityId"];
    if (typeof value === "string") {
      return value;
    }
    cursor = cursor.parent;
  }
  return null;
}

export function applyObjectTransform(
  target: Object3D,
  position: { readonly x: number; readonly y: number; readonly z: number },
  rotation?: { readonly x: number; readonly y: number; readonly z: number; readonly w: number },
): void {
  target.position.set(position.x, position.y, position.z);
  if (rotation !== undefined) {
    target.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
  }
}

export function attachEditorLighting(scene: Scene): DirectionalLight {
  scene.add(new HemisphereLight(0xdbeafe, 0x1e293b, 0.85));
  const keyLight = new DirectionalLight(0xffffff, 1.4);
  keyLight.position.set(12, 20, 14);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  scene.add(keyLight);
  return keyLight;
}
