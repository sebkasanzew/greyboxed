import type { FramebufferHealth, RenderBackendPreference } from "@greyboxed/contracts";
import type { PerspectiveCamera, Scene } from "three";
import { WebGLRenderer } from "three";
import {
  type PixelReadableGlContext,
  probeWebGlFramebuffer,
  type SceneRenderTelemetry,
} from "./scene-diagnostics";

type RenderBackend = "webgpu" | "webgl2";

export interface ShadowCapableRenderer {
  shadowMap: { enabled: boolean };
  render(scene: Scene, camera: PerspectiveCamera): void;
  setSize(width: number, height: number, updateStyle?: boolean): void;
  dispose(): void | Promise<void>;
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

export interface GameRenderer {
  readonly backend: RenderBackend;
  render(scene: Scene, camera: PerspectiveCamera): void;
  getRenderTelemetry(): SceneRenderTelemetry;
  getGlContext(): WebGLRenderingContext | WebGL2RenderingContext | null;
  setSize(width: number, height: number): void;
  dispose(): void;
}

interface RendererTelemetryHooks {
  onAfterRender?(): void;
  readTelemetry?(): SceneRenderTelemetry;
  readGlContext?(): WebGLRenderingContext | WebGL2RenderingContext | null;
}

export function wrapRenderer(
  backend: RenderBackend,
  renderer: ShadowCapableRenderer,
  hooks?: RendererTelemetryHooks,
): GameRenderer {
  renderer.shadowMap.enabled = true;
  return {
    backend,
    render(scene: Scene, camera: PerspectiveCamera): void {
      renderer.render(scene, camera);
      hooks?.onAfterRender?.();
    },
    getRenderTelemetry(): SceneRenderTelemetry {
      return (
        hooks?.readTelemetry?.() ?? {
          backend,
          drawCalls: 0,
          triangles: 0,
          framebuffer: null,
        }
      );
    },
    getGlContext(): WebGLRenderingContext | WebGL2RenderingContext | null {
      return hooks?.readGlContext?.() ?? null;
    },
    setSize(width: number, height: number): void {
      renderer.setSize(width, height, false);
    },
    dispose(): void {
      void renderer.dispose();
    },
  };
}

function readFramebufferSafely(renderer: {
  getContext?(): PixelReadableGlContext | null;
}): FramebufferHealth | null {
  if (typeof renderer.getContext !== "function") {
    return null;
  }
  const gl = renderer.getContext();
  if (gl === null) {
    return null;
  }
  return probeWebGlFramebuffer(gl);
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
  collectDiagnostics = false,
): Promise<GameRenderer> {
  if (preference !== "webgl2" && (await hasWebGpuAdapter())) {
    try {
      const { WebGPURenderer } = await import("three/webgpu");
      const webgpuRenderer = new WebGPURenderer({ canvas, antialias: true });
      let drawCalls = 0;
      let triangles = 0;
      const wrapped = wrapRenderer("webgpu", webgpuRenderer, {
        onAfterRender(): void {
          drawCalls = webgpuRenderer.info.render.drawCalls;
          triangles = webgpuRenderer.info.render.triangles;
        },
        readTelemetry(): SceneRenderTelemetry {
          return {
            backend: "webgpu",
            drawCalls,
            triangles,
            framebuffer: null,
          };
        },
      });
      await webgpuRenderer.init();
      return wrapped;
    } catch {
      if (preference === "webgpu") {
        throw new Error("WebGPU renderer initialization failed");
      }
    }
  }

  const webglRenderer = new WebGLRenderer({ canvas, antialias: true });
  let drawCalls = 0;
  let triangles = 0;
  let framebuffer: FramebufferHealth | null = null;

  return wrapRenderer("webgl2", webglRenderer, {
    onAfterRender(): void {
      drawCalls = webglRenderer.info.render.calls;
      triangles = webglRenderer.info.render.triangles;
      if (collectDiagnostics) {
        framebuffer = readFramebufferSafely(webglRenderer);
      }
    },
    readTelemetry(): SceneRenderTelemetry {
      return {
        backend: "webgl2",
        drawCalls,
        triangles,
        framebuffer,
      };
    },
    readGlContext(): WebGLRenderingContext | WebGL2RenderingContext {
      return webglRenderer.getContext();
    },
  });
}
