import { type HtmlSurfaceSpec, vec3Meters } from "@greyboxed/contracts";
import { describe, expect, it, vi } from "vitest";
import {
  detectHtmlInCanvasCapabilities,
  isSameOriginUrl,
  resolveHtmlSurfaceMode,
} from "../src/html-surface/mode";

const BASE_SPEC: HtmlSurfaceSpec = {
  id: "tv-1",
  position: vec3Meters(0, 1.5, -3),
  widthMeters: 2,
  heightMeters: 1.125,
  pixelWidth: 640,
  pixelHeight: 360,
  source: { kind: "inline", html: "<button data-surface-action='ok'>OK</button>" },
  mode: "auto",
  interactive: true,
};

describe("HtmlSurface mode selection", () => {
  it("detects Chrome 157 HTML-in-Canvas support per backend and degrades cleanly", () => {
    expect(detectHtmlInCanvasCapabilities(null, "webgpu").supported).toBe(false);
    expect(detectHtmlInCanvasCapabilities({}, "webgl2").supported).toBe(false);

    const webgpuCanvas = {
      updateElementGeometry: vi.fn(),
      requestPaint: vi.fn(),
      getContext: (id: string) => (id === "webgpu" ? { drawElementImageToTexture: vi.fn() } : null),
    };
    expect(detectHtmlInCanvasCapabilities(webgpuCanvas, "webgpu")).toEqual({
      supported: true,
      api: "webgpu",
      hasUpdateElementGeometry: true,
      hasRequestPaint: true,
    });

    const webglCanvas = {
      updateElementGeometry: vi.fn(),
      getContext: (id: string) => (id === "webgl2" ? { texElementSubImage2D: vi.fn() } : null),
    };
    expect(detectHtmlInCanvasCapabilities(webglCanvas, "webgl2")).toEqual({
      supported: true,
      api: "webgl2",
      hasUpdateElementGeometry: true,
      hasRequestPaint: false,
    });
  });

  it("checks same-origin URLs safely", () => {
    expect(isSameOriginUrl("/examples/tv-app.html", "http://localhost:5173")).toBe(true);
    expect(isSameOriginUrl("http://localhost:5173/app", "http://localhost:5173")).toBe(true);
    expect(isSameOriginUrl("https://example.com/app", "http://localhost:5173")).toBe(false);
    expect(isSameOriginUrl("http://[::1", "http://localhost:5173")).toBe(false);
  });

  it("selects canvas-texture for inline/same-origin when supported and falls back otherwise", () => {
    expect(resolveHtmlSurfaceMode(BASE_SPEC, { supported: true }, "http://localhost:5173")).toEqual(
      { activeMode: "canvas-texture" },
    );

    expect(
      resolveHtmlSurfaceMode(BASE_SPEC, { supported: false }, "http://localhost:5173"),
    ).toEqual({ activeMode: "css3d", fallbackReason: "html-in-canvas-unsupported" });

    expect(
      resolveHtmlSurfaceMode(
        {
          mode: "auto",
          source: { kind: "iframe", url: "/examples/tv-app.html", title: "Local TV" },
        },
        { supported: true },
        "http://localhost:5173",
      ),
    ).toEqual({ activeMode: "canvas-texture" });

    expect(
      resolveHtmlSurfaceMode(
        {
          mode: "auto",
          source: { kind: "iframe", url: "https://example.org/embed", title: "Remote TV" },
        },
        { supported: true },
        "http://localhost:5173",
      ),
    ).toEqual({ activeMode: "css3d", fallbackReason: "cross-origin-iframe" });

    expect(
      resolveHtmlSurfaceMode(
        { ...BASE_SPEC, mode: "css3d" },
        { supported: true },
        "http://localhost:5173",
      ),
    ).toEqual({ activeMode: "css3d" });
  });
});
