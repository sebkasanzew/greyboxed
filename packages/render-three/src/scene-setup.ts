import type { EntityId, EntitySnapshot, LevelConfig, VisualSpec } from "@greyboxed/contracts";
import { Color, type GridHelper, type Object3D, PerspectiveCamera, Scene } from "three";
import type { GlbSceneLoader } from "./asset-loader";
import { SCENE_BACKGROUND_HEX } from "./scene-diagnostics";
import { attachSceneLighting, createLevelGrid } from "./scene-level-builder";
import { createVisual, type ManagedVisual } from "./visual-factory";

interface BaseLevelScene {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly staticVisuals: ManagedVisual[];
  readonly gridHelper: GridHelper;
}

export function createBaseLevelScene(
  level: LevelConfig,
  assetLoader: GlbSceneLoader,
  cameraDistance: number,
  cameraHeight: number,
): BaseLevelScene {
  const scene = new Scene();
  scene.background = new Color(SCENE_BACKGROUND_HEX);

  const camera = new PerspectiveCamera(55, 16 / 9, 0.1, 200);
  camera.position.set(0, cameraHeight, cameraDistance);

  const keyLight = attachSceneLighting(scene);

  const staticVisuals: ManagedVisual[] = [];
  for (const staticObj of level.staticObjects) {
    const visual = createVisual(staticObj.visual, assetLoader);
    applyObjectTransform(visual.root, staticObj);
    scene.add(visual.root);
    staticVisuals.push(visual);
  }

  const gridHelper = createLevelGrid(
    scene,
    keyLight,
    level,
    staticVisuals.map((v) => v.root),
  );

  return { scene, camera, staticVisuals, gridHelper };
}

function applyObjectTransform(
  root: Object3D,
  spatial: Pick<EntitySnapshot, "position" | "rotation">,
): void {
  root.position.set(spatial.position.x, spatial.position.y, spatial.position.z);
  root.quaternion.set(
    spatial.rotation.x,
    spatial.rotation.y,
    spatial.rotation.z,
    spatial.rotation.w,
  );
}

export function resizePerspectiveCamera(
  camera: PerspectiveCamera,
  width: number,
  height: number,
): void {
  if (width <= 0 || height <= 0) {
    return;
  }
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

export function disposeManagedVisuals(scene: Scene, visuals: Iterable<ManagedVisual>): void {
  for (const visual of visuals) {
    scene.remove(visual.root);
    visual.dispose();
  }
}

export function syncEntityVisuals(
  scene: Scene,
  visualMap: Map<EntityId, ManagedVisual>,
  entities: readonly EntitySnapshot[],
  factory: (spec: VisualSpec) => ManagedVisual,
  onRemoved?: (id: EntityId) => void,
): void {
  const seen = new Set<EntityId>();
  for (const entity of entities) {
    seen.add(entity.id);
    let visual = visualMap.get(entity.id);
    if (visual === undefined) {
      visual = factory(entity.visual);
      visualMap.set(entity.id, visual);
      scene.add(visual.root);
    }
    applyObjectTransform(visual.root, entity);
  }
  for (const [id, visual] of visualMap) {
    if (!seen.has(id)) {
      scene.remove(visual.root);
      visual.dispose();
      visualMap.delete(id);
      onRemoved?.(id);
    }
  }
}
