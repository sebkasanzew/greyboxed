import type { LevelConfig } from "@greyboxed/contracts";
import { DirectionalLight, GridHelper, HemisphereLight, type Object3D, type Scene } from "three";

export function attachSceneLighting(scene: Scene): DirectionalLight {
  scene.add(new HemisphereLight(0xdbeafe, 0x1e293b, 0.85));
  const keyLight = new DirectionalLight(0xffffff, 1.4);
  keyLight.position.set(10, 18, 12);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 60;
  scene.add(keyLight);
  return keyLight;
}

export function createLevelGrid(
  scene: Scene,
  keyLight: DirectionalLight,
  level: LevelConfig,
  solidRoots: readonly Object3D[],
): GridHelper {
  const shadowBound = level.groundHalfExtent + 4;
  keyLight.shadow.camera.left = -shadowBound;
  keyLight.shadow.camera.right = shadowBound;
  keyLight.shadow.camera.top = shadowBound;
  keyLight.shadow.camera.bottom = -shadowBound;
  keyLight.shadow.camera.updateProjectionMatrix();

  for (const root of solidRoots) {
    root.updateMatrixWorld(true);
  }
  const groundSpan = Math.max(2, Math.round(level.groundHalfExtent * 2));
  const gridHelper = new GridHelper(groundSpan, groundSpan, 0x38bdf8, 0x334155);
  gridHelper.position.y = 0.01;
  scene.add(gridHelper);
  return gridHelper;
}
