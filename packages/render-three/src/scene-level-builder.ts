import type { LevelConfig } from "@greyboxed/contracts";
import { type DirectionalLight, GridHelper, type Object3D, type Scene } from "three";
import type { GlbSceneLoader } from "./asset-loader";
import { createTriggerVisual } from "./trigger-visual";
import { createVisual, type ManagedVisual } from "./visual-factory";

export function populateLevelStaticVisuals(
  scene: Scene,
  keyLight: DirectionalLight,
  level: LevelConfig,
  assetLoader: GlbSceneLoader,
): {
  readonly staticVisuals: ManagedVisual[];
  readonly solidRoots: Object3D[];
  readonly gridHelper: GridHelper;
} {
  const shadowBound = level.groundHalfExtent + 4;
  keyLight.shadow.camera.left = -shadowBound;
  keyLight.shadow.camera.right = shadowBound;
  keyLight.shadow.camera.top = shadowBound;
  keyLight.shadow.camera.bottom = -shadowBound;
  keyLight.shadow.camera.updateProjectionMatrix();

  const staticVisuals: ManagedVisual[] = [];
  const solidRoots: Object3D[] = [];
  for (const staticObj of level.staticObjects) {
    const visual = createVisual(staticObj.visual, assetLoader);
    visual.root.position.set(staticObj.position.x, staticObj.position.y, staticObj.position.z);
    visual.root.quaternion.set(
      staticObj.rotation.x,
      staticObj.rotation.y,
      staticObj.rotation.z,
      staticObj.rotation.w,
    );
    visual.root.updateMatrixWorld(true);
    scene.add(visual.root);
    staticVisuals.push(visual);
    solidRoots.push(visual.root);
  }

  for (const volume of level.triggerVolumes) {
    const visual = createTriggerVisual(volume);
    if (visual !== undefined) {
      scene.add(visual.root);
      staticVisuals.push(visual);
    }
  }

  const groundSpan = level.groundHalfExtent * 2;
  const gridHelper = new GridHelper(groundSpan, groundSpan, 0x38bdf8, 0x334155);
  gridHelper.position.y = 0.01;
  scene.add(gridHelper);
  return { staticVisuals, solidRoots, gridHelper };
}
