import { assertGlbUrl } from "@greyboxed/contracts";
import type { AnimationClip, Object3D } from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkeleton } from "three/addons/utils/SkeletonUtils.js";

export { assertGlbUrl };

export interface LoadedGlbAsset {
  readonly scene: Object3D;
  readonly animations: readonly AnimationClip[];
}

export interface GlbSceneLoader {
  loadScene(url: string): Promise<Object3D>;
  loadAsset?(url: string): Promise<LoadedGlbAsset>;
}

/** Caching GLTF/GLB loader configured with Meshopt decoding and skeleton-safe cloning. */
export class GLTFAssetLoader implements GlbSceneLoader {
  private readonly loader: GLTFLoader;
  private readonly cache = new Map<string, Promise<GLTF>>();

  constructor() {
    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);
  }

  loadGlb(url: string): Promise<GLTF> {
    const validatedUrl = assertGlbUrl(url);
    const cached = this.cache.get(validatedUrl);
    if (cached !== undefined) {
      return cached;
    }
    const loading = this.loader.loadAsync(validatedUrl);
    this.cache.set(validatedUrl, loading);
    return loading;
  }

  async loadAsset(url: string): Promise<LoadedGlbAsset> {
    const gltf = await this.loadGlb(url);
    return {
      scene: cloneSkeleton(gltf.scene),
      animations: gltf.animations,
    };
  }

  async loadScene(url: string): Promise<Object3D> {
    const gltf = await this.loadGlb(url);
    return cloneSkeleton(gltf.scene);
  }
}
