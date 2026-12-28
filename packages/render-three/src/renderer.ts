import type { RenderBackendPreference } from "@greyboxed/contracts";
import type { PerspectiveCamera, Scene } from "three";
import { WebGLRenderer } from "three";

type RenderBackend = "webgpu" | "webgl2";

export interface GameRenderer {
  readonly backend: RenderBackend;
  render(scene: Scene, camera: PerspectiveCamera): void;
  setSize(width: number, height: number): void;
  dispose(): void;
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
      await webgpuRenderer.init();
      return {
        backend: "webgpu",
        render(scene: Scene, camera: PerspectiveCamera): void {
          webgpuRenderer.render(scene, camera);
        },
        setSize(width: number, height: number): void {
          webgpuRenderer.setSize(width, height, false);
        },
        dispose(): void {
          void webgpuRenderer.dispose();
        },
      };
    } catch {
      if (preference === "webgpu") {
        throw new Error("WebGPU renderer initialization failed");
      }
    }
  }

  const webglRenderer = new WebGLRenderer({ canvas, antialias: true });
  webglRenderer.shadowMap.enabled = true;

  return {
    backend: "webgl2",
    render(scene: Scene, camera: PerspectiveCamera): void {
      webglRenderer.render(scene, camera);
    },
    setSize(width: number, height: number): void {
      webglRenderer.setSize(width, height, false);
    },
    dispose(): void {
      webglRenderer.dispose();
    },
  };
}
