import type { HtmlSurfaceSpec } from "@greyboxed/contracts";

export type HtmlSurfaceActiveMode = "canvas-texture" | "css3d";
export type HtmlSurfaceFallbackReason = "cross-origin-iframe" | "html-in-canvas-unsupported";

export interface HtmlInCanvasCapabilities {
  readonly supported: boolean;
  readonly api: "webgpu" | "webgl2" | "none";
  readonly hasUpdateElementGeometry: boolean;
  readonly hasRequestPaint: boolean;
}

export interface HtmlSurfaceModeResolution {
  readonly activeMode: HtmlSurfaceActiveMode;
  readonly fallbackReason?: HtmlSurfaceFallbackReason;
}

export interface WebGpuQueueLike {
  readonly drawElementImageToTexture?: (
    source: { readonly source: object },
    destination: {
      readonly texture: unknown;
      readonly size: { readonly width: number; readonly height: number };
    },
  ) => void;
}

export interface WebGpuDeviceLike {
  readonly queue?: WebGpuQueueLike;
}

export interface HtmlInCanvasDetectionOptions {
  readonly webgpuDevice?: WebGpuDeviceLike | null;
  readonly queue?: WebGpuQueueLike | null;
}

export interface DrawableCanvasLike {
  updateElementGeometry?: (
    element: object,
    options: { readonly canvasTransform?: DOMMatrixInit | readonly number[] },
  ) => void;
  requestPaint?: () => void;
  getContext?: (id: string) => unknown;
}

function hasMethod(target: unknown, key: string): boolean {
  return (
    typeof target === "object" && target !== null && typeof Reflect.get(target, key) === "function"
  );
}

/**
 * Detects Chrome 157+ HTML-in-Canvas drawable element support for the active render backend.
 * For WebGPU, checks `device.queue.drawElementImageToTexture` (plus a context fallback).
 * Returns `supported: false` cleanly in non-Chromium browsers, older Chromium builds, and Node.
 */
export function detectHtmlInCanvasCapabilities(
  canvas: DrawableCanvasLike | null | undefined,
  backend = "webgl2",
  options: HtmlInCanvasDetectionOptions = {},
): HtmlInCanvasCapabilities {
  if (canvas === null || canvas === undefined) {
    return {
      supported: false,
      api: "none",
      hasUpdateElementGeometry: false,
      hasRequestPaint: false,
    };
  }
  const hasUpdateElementGeometry = typeof canvas.updateElementGeometry === "function";
  const hasRequestPaint = typeof canvas.requestPaint === "function";

  let api: "webgpu" | "webgl2" | "none" = "none";
  if (backend === "webgpu") {
    const queue = options.queue ?? options.webgpuDevice?.queue;
    const ctx = canvas.getContext?.("webgpu");
    if (
      hasMethod(queue, "drawElementImageToTexture") ||
      hasMethod(ctx, "drawElementImageToTexture")
    ) {
      api = "webgpu";
    }
  } else {
    const ctx = canvas.getContext?.("webgl2");
    if (hasMethod(ctx, "texElementSubImage2D")) {
      api = "webgl2";
    }
  }

  return {
    supported: hasUpdateElementGeometry && api !== "none",
    api,
    hasUpdateElementGeometry,
    hasRequestPaint,
  };
}

/**
 * Returns true when `rawUrl` resolves to the exact same origin as `pageOrigin`.
 * Relative URLs resolve against `pageOrigin`; invalid URLs return false.
 */
export function isSameOriginUrl(rawUrl: string, pageOrigin: string): boolean {
  try {
    const base = new URL(pageOrigin);
    const resolved = new URL(rawUrl, base);
    return resolved.origin === base.origin;
  } catch {
    return false;
  }
}

/**
 * Chooses the active rendering mode for an **HTML Surface** based on spec preference,
 * same-origin security constraints, and detected Chrome 157 HTML-in-Canvas capabilities.
 */
export function resolveHtmlSurfaceMode(
  spec: Pick<HtmlSurfaceSpec, "mode" | "source">,
  capabilities: Pick<HtmlInCanvasCapabilities, "supported">,
  pageOrigin: string,
): HtmlSurfaceModeResolution {
  if (spec.mode === "css3d") {
    return { activeMode: "css3d" };
  }
  if (spec.source.kind === "iframe" && !isSameOriginUrl(spec.source.url, pageOrigin)) {
    return { activeMode: "css3d", fallbackReason: "cross-origin-iframe" };
  }
  if (!capabilities.supported) {
    return { activeMode: "css3d", fallbackReason: "html-in-canvas-unsupported" };
  }
  return { activeMode: "canvas-texture" };
}
