import type { RenderBackendPreference } from "@greyboxed/contracts";
import type { PerspectiveCamera, Scene } from "three";
import { WebGLRenderer } from "three";

type RenderBackend = "webgpu" | "webgl2";

export interface ShadowCapableRenderer {
  shadowMap: { enabled: boolean };
  render(scene: Scene, camera: PerspectiveCamera): void;
  setSize(width: number, height: number, updateStyle?: boolean): void;
  dispose(): void | Promise<void>;
}

export interface GameRenderer {
  readonly backend: RenderBackend;
  render(scene: Scene, camera: PerspectiveCamera): void;
  setSize(width: number, height: number): void;
  dispose(): void;
}

export function wrapRenderer(
  backend: RenderBackend,
  renderer: ShadowCapableRenderer,
): GameRenderer {
  renderer.shadowMap.enabled = true;
  return {
    backend,
    render(scene: Scene, camera: PerspectiveCamera): void {
      renderer.render(scene, camera);
    },
    setSize(width: number, height: number): void {
      renderer.setSize(width, height, false);
    },
    dispose(): void {
      void renderer.dispose();
    },
  };
}

async function hasWebGpuAdapter(): Promise<boolean> {
  if (typeof navigator === "undefined" || !("gpu" in navigator)) {
    return false;
  }
  try {
    return (await navigator.gpu.requestAdapter()) !== null;
  } catch {
    return false;
  }
}

export async function createRenderer(
  canvas: HTMLCanvasElement,
  preference: RenderBackendPreference,
): Promise<GameRenderer> {
  if (preference !== "webgl2" && (await hasWebGpuAdapter())) {
    try {
      const { WebGPURenderer } = await import("three/webgpu");
      const webgpuRenderer = new WebGPURenderer({ canvas, antialias: true });
      const wrapped = wrapRenderer("webgpu", webgpuRenderer);
      await webgpuRenderer.init();
      return wrapped;
    } catch {
      if (preference === "webgpu") {
        throw new Error("WebGPU renderer initialization failed");
      }
    }
  }

  return wrapRenderer("webgl2", new WebGLRenderer({ canvas, antialias: true }));
}
