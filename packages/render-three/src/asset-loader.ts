import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export function assertGlbUrl(url: string): string {
  const cleanUrl = url.split("?")[0]?.split("#")[0] ?? "";
  if (!cleanUrl.toLowerCase().endsWith(".glb")) {
    throw new Error(`Expected optimized .glb asset URL, received: ${url}`);
  }
  return url;
}

export class GLTFAssetLoader {
  private readonly loader: GLTFLoader;

  constructor() {
    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);
  }

  loadGlb(url: string): Promise<GLTF> {
    const validatedUrl = assertGlbUrl(url);
    return this.loader.loadAsync(validatedUrl);
  }
}
