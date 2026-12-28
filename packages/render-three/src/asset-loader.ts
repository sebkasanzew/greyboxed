import { assertGlbUrl } from "@greyboxed/contracts";
import type { Object3D } from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export { assertGlbUrl };

export interface GlbSceneLoader {
  loadScene(url: string): Promise<Object3D>;
}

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

  async loadScene(url: string): Promise<Object3D> {
    const gltf = await this.loadGlb(url);
    return gltf.scene.clone(true);
  }
}
