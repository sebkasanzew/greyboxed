import type { LevelConfig } from "@greyboxed/contracts";
import {
  Box3,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  GridHelper,
  Group,
  HemisphereLight,
  Material,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  RingGeometry,
  type Scene,
  Vector3,
} from "three";
import type { GlbSceneLoader } from "./asset-loader";
import type { OrbitCameraRig } from "./camera-rigs";
import { createTriggerVisual } from "./trigger-visual";
import { createVisual, type ManagedVisual } from "./visual-factory";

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

export function rebuildLevelGrid(
  scene: Scene,
  previous: GridHelper | null,
  groundHalfExtent: number,
  keyLight: DirectionalLight,
): GridHelper {
  if (previous !== null) {
    scene.remove(previous);
    previous.dispose();
  }
  const span = Math.max(2, Math.round(groundHalfExtent * 2));
  const next = new GridHelper(span, span, 0x38bdf8, 0x334155);
  next.position.y = 0.01;
  scene.add(next);
  const bound = groundHalfExtent + 4;
  keyLight.shadow.camera.left = -bound;
  keyLight.shadow.camera.right = bound;
  keyLight.shadow.camera.top = bound;
  keyLight.shadow.camera.bottom = -bound;
  return next;
}

export function clearSceneVisualMap(scene: Scene, map: Map<string, ManagedVisual>): void {
  for (const visual of map.values()) {
    scene.remove(visual.root);
    visual.dispose();
  }
  map.clear();
}

export function setMapVisibility(map: Map<string, ManagedVisual>, visible: boolean): void {
  for (const visual of map.values()) {
    visual.root.visible = visible;
  }
}

export interface PreviewVisualMaps {
  readonly staticVisuals: Map<string, ManagedVisual>;
  readonly triggerVisuals: Map<string, ManagedVisual>;
  readonly platformVisuals: Map<string, ManagedVisual>;
  readonly propPreviewVisuals: Map<string, ManagedVisual>;
  readonly triggerRoots: Object3D[];
}

export function clearPreviewVisualMaps(scene: Scene, maps: PreviewVisualMaps): void {
  clearSceneVisualMap(scene, maps.staticVisuals);
  clearSceneVisualMap(scene, maps.triggerVisuals);
  clearSceneVisualMap(scene, maps.platformVisuals);
  clearSceneVisualMap(scene, maps.propPreviewVisuals);
  maps.triggerRoots.length = 0;
}

export function mountLevelPreviewVisuals(
  scene: Scene,
  level: LevelConfig,
  assetLoader: GlbSceneLoader,
  maps: PreviewVisualMaps,
): void {
  clearPreviewVisualMaps(scene, maps);

  const mount = (
    spec:
      | LevelConfig["staticObjects"][number]
      | LevelConfig["props"][number]
      | LevelConfig["kinematicPlatforms"][number],
    position: { readonly x: number; readonly y: number; readonly z: number },
    rotation:
      | { readonly x: number; readonly y: number; readonly z: number; readonly w: number }
      | undefined,
    targetMap: Map<string, ManagedVisual>,
  ): void => {
    const visual = createVisual(spec.visual, assetLoader);
    applyObjectTransform(visual.root, position, rotation);
    tagObjectEntityId(visual.root, spec.id);
    scene.add(visual.root);
    targetMap.set(spec.id, visual);
  };

  for (const s of level.staticObjects) mount(s, s.position, s.rotation, maps.staticVisuals);
  for (const p of level.kinematicPlatforms) mount(p, p.origin, undefined, maps.platformVisuals);
  for (const pr of level.props) mount(pr, pr.position, undefined, maps.propPreviewVisuals);
  for (const trigger of level.triggerVolumes) {
    const visual = createTriggerVisual(trigger);
    if (visual === undefined) continue;
    tagObjectEntityId(visual.root, trigger.id);
    scene.add(visual.root);
    maps.triggerVisuals.set(trigger.id, visual);
    maps.triggerRoots.push(visual.root);
  }
}

export function focusOrbitRigOnObject(
  scene: Scene,
  rig: OrbitCameraRig,
  target: Object3D | undefined,
): void {
  if (target === undefined) return;
  scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(target);
  if (box.isEmpty()) return;
  const center = box.getCenter(new Vector3());
  const size = box.getSize(new Vector3());
  const radius = Math.max(size.x, size.y, size.z, 1.5);
  rig.focusOn(center.x, center.y, center.z, Math.max(5, radius * 2.4));
}

export function resolveSelectedPreviewObject(
  maps: PreviewVisualMaps,
  spawnMarker: Object3D,
  selectedId: string | null,
): Object3D | undefined {
  if (selectedId === null) return undefined;
  if (selectedId === "SPAWN_PLAYER") return spawnMarker;
  const buckets = [
    maps.propPreviewVisuals,
    maps.platformVisuals,
    maps.triggerVisuals,
    maps.staticVisuals,
  ];
  for (const bucket of buckets) {
    const match = bucket.get(selectedId);
    if (match !== undefined) return match.root;
  }
  return undefined;
}
