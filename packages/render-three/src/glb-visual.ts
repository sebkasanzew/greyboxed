import type { EntityAnimationState, VisualSpec } from "@greyboxed/contracts";
import {
  type AnimationAction,
  AnimationClip,
  AnimationMixer,
  type Camera,
  Group,
  LOD,
  LoopOnce,
  LoopRepeat,
  Material,
  Mesh,
  type MeshStandardMaterial,
  type Object3D,
} from "three";
import type { GlbSceneLoader, LoadedGlbAsset } from "./asset-loader";

const LOD1_DISTANCE_METERS = 12;
const LOD2_DISTANCE_METERS = 28;
const CROSSFADE_SECONDS = 0.15;

export interface ManagedVisual {
  readonly root: Object3D;
  readonly highlightMaterial?: MeshStandardMaterial;
  updateFrame?(
    camera: Camera,
    animation: EntityAnimationState | undefined,
    dtSeconds: number,
  ): void;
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

function enableShadows(root: Object3D): void {
  root.traverse((child) => {
    if (child instanceof Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

function loadGlbAsset(loader: GlbSceneLoader, url: string): Promise<LoadedGlbAsset> {
  if (loader.loadAsset !== undefined) {
    return loader.loadAsset(url);
  }
  return loader.loadScene(url).then((scene) => ({ scene, animations: [] }));
}

function configureAction(action: AnimationAction, animation: EntityAnimationState): void {
  const shouldLoop = animation.loop !== false;
  action.setLoop(shouldLoop ? LoopRepeat : LoopOnce, shouldLoop ? Number.POSITIVE_INFINITY : 1);
  action.clampWhenFinished = !shouldLoop;
  action.timeScale = animation.speed ?? 1;
}

function createAnimationController(root: Object3D, clips: readonly AnimationClip[]) {
  const mixer = new AnimationMixer(root);
  const clipList = [...clips];
  let activeClipName: string | undefined;
  let activeAction: AnimationAction | undefined;

  return {
    update(animation: EntityAnimationState | undefined, dtSeconds: number): void {
      if (animation === undefined) {
        if (activeAction !== undefined) {
          activeAction.fadeOut(CROSSFADE_SECONDS);
          activeAction = undefined;
          activeClipName = undefined;
        }
        mixer.update(Math.max(0, dtSeconds));
        return;
      }

      if (animation.clip !== activeClipName) {
        const clip = AnimationClip.findByName(clipList, animation.clip);
        if (clip !== null) {
          const nextAction = mixer.clipAction(clip);
          configureAction(nextAction, animation);
          nextAction.reset();
          nextAction.enabled = true;
          nextAction.setEffectiveWeight(1);
          nextAction.play();
          if (activeAction !== undefined && activeAction !== nextAction) {
            activeAction.crossFadeTo(nextAction, CROSSFADE_SECONDS, false);
          }
          activeAction = nextAction;
          activeClipName = animation.clip;
        }
      } else if (activeAction !== undefined) {
        configureAction(activeAction, animation);
      }

      mixer.update(Math.max(0, dtSeconds));
    },
    dispose(): void {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      activeAction = undefined;
      activeClipName = undefined;
    },
  };
}

export function createGlbVisual(
  spec: Extract<VisualSpec, { readonly shape: "glb" }>,
  loader: GlbSceneLoader,
): ManagedVisual {
  const container = new Group();
  container.scale.set(spec.scale.x, spec.scale.y, spec.scale.z);
  const hasLods = spec.lods?.lod1 !== undefined || spec.lods?.lod2 !== undefined;
  const lod = hasLods ? new LOD() : undefined;
  if (lod !== undefined) {
    container.add(lod);
  }

  let disposed = false;
  let animator: ReturnType<typeof createAnimationController> | undefined;

  const mountLevel = (scene: Object3D, distance: number): void => {
    enableShadows(scene);
    if (lod !== undefined) {
      lod.addLevel(scene, distance);
    } else {
      container.add(scene);
    }
  };

  const loadAndMount = (
    url: string,
    distance: number,
    onMounted?: (asset: LoadedGlbAsset) => void,
  ): void => {
    loadGlbAsset(loader, url)
      .then((asset) => {
        if (disposed) {
          disposeObjectTree(asset.scene);
          return;
        }
        mountLevel(asset.scene, distance);
        onMounted?.(asset);
      })
      .catch(() => {
        // Missing runtime asset leaves empty group or higher LODs active without crashing
      });
  };

  loadAndMount(spec.url, 0, (asset) => {
    if (asset.animations.length > 0) {
      animator = createAnimationController(asset.scene, asset.animations);
    }
  });

  const optionalLods: readonly (readonly [string | undefined, number])[] = [
    [spec.lods?.lod1, LOD1_DISTANCE_METERS],
    [spec.lods?.lod2, LOD2_DISTANCE_METERS],
  ];
  for (const [url, distance] of optionalLods) {
    if (url !== undefined) {
      loadAndMount(url, distance);
    }
  }

  return {
    root: container,
    updateFrame(
      camera: Camera,
      animation: EntityAnimationState | undefined,
      dtSeconds: number,
    ): void {
      if (lod !== undefined) {
        camera.updateMatrixWorld();
        lod.updateWorldMatrix(true, false);
        lod.update(camera);
      }
      animator?.update(animation, dtSeconds);
    },
    dispose(): void {
      disposed = true;
      animator?.dispose();
      animator = undefined;
      disposeObjectTree(container);
      container.clear();
    },
  };
}
