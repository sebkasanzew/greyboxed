import { type HtmlSurfaceSpec, vec3Meters } from "@greyboxed/contracts";
import { describe, expect, it, vi } from "vitest";
import { createHtmlSurfaceHost } from "../src/html-surface/host";
import type { DrawableCanvasLike } from "../src/html-surface/mode";
import { createFakeDocument, type FakeElement, isFakeElement } from "./fake-surface-dom";

function makeSpec(overrides: Partial<HtmlSurfaceSpec> = {}): HtmlSurfaceSpec {
  return {
    id: "tv-demo",
    position: vec3Meters(0, 1.5, -3),
    widthMeters: 2.4,
    heightMeters: 1.35,
    pixelWidth: 640,
    pixelHeight: 360,
    source: { kind: "inline", elementId: "screen-content" },
    mode: "auto",
    interactive: true,
    ...overrides,
  };
}

describe("createHtmlSurfaceHost", () => {
  it("mounts drawable HTML-in-Canvas when supported and updates element geometry", () => {
    const doc = createFakeDocument();
    const root = doc.createElement();
    const canvas: FakeElement & DrawableCanvasLike = doc.createElement();
    const content = doc.createElement();
    content.setAttribute("data-surface-action", "channel-up");
    doc.byId.set("screen-content", content);

    const updateElementGeometry = vi.fn();
    const requestPaint = vi.fn();
    const onSurfaceAction = vi.fn();
    canvas.updateElementGeometry = updateElementGeometry;
    canvas.requestPaint = requestPaint;

    const host = createHtmlSurfaceHost({
      root,
      canvas,
      spec: makeSpec(),
      capabilities: {
        supported: true,
        api: "webgl2",
        hasUpdateElementGeometry: true,
        hasRequestPaint: true,
      },
      onSurfaceAction,
    });

    expect(host.resolution.activeMode).toBe("canvas-texture");
    expect(canvas.getAttribute("content")).toBe("drawable");
    expect(host.element.getAttribute("drawable")).toBe("");

    host.updateTransform({
      canvasTransform: {
        visible: true,
        facingCamera: true,
        matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
        domMatrixInit: { m11: 1, m22: 1, m33: 1, m44: 1 },
      },
    });
    expect(updateElementGeometry).toHaveBeenCalledTimes(1);
    expect(requestPaint).toHaveBeenCalledTimes(1);

    const fakeEvent = new Event("click");
    Object.defineProperty(fakeEvent, "target", { value: content });
    if (isFakeElement(host.element)) {
      host.element.dispatch("click", fakeEvent);
    }
    expect(onSurfaceAction).toHaveBeenCalledWith({
      surfaceId: "tv-demo",
      action: "channel-up",
      eventType: "click",
    });

    host.setInteractive(false);
    expect(host.element.style.pointerEvents).toBe("none");

    host.dispose();
    expect(canvas.children).toHaveLength(0);
  });

  it("falls back to camera-synced CSS3D for cross-origin iframes and cleans up on dispose", () => {
    const doc = createFakeDocument();
    const root = doc.createElement();
    const canvas = doc.createElement();

    const host = createHtmlSurfaceHost({
      root,
      canvas,
      spec: makeSpec({
        source: {
          kind: "iframe",
          url: "https://example.org/embed",
          title: "External Screen",
          sandbox: "allow-scripts",
          allow: "fullscreen",
        },
      }),
      capabilities: {
        supported: true,
        api: "webgpu",
        hasUpdateElementGeometry: true,
        hasRequestPaint: true,
      },
    });

    expect(host.resolution).toEqual({
      activeMode: "css3d",
      fallbackReason: "cross-origin-iframe",
    });
    expect(host.iframe).not.toBeNull();
    expect(host.iframe?.getAttribute("sandbox")).toBe("allow-scripts");
    expect(host.iframe?.getAttribute("allow")).toBe("fullscreen");
    expect(root.children).toHaveLength(1);

    host.updateTransform({
      css3dTransform: {
        visible: true,
        facingCamera: true,
        cssTransform:
          "translate(400px, 300px) perspective(700px) matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)",
        widthPx: 640,
        heightPx: 360,
        fovPx: 700,
      },
    });
    expect(host.element.style.visibility).toBe("visible");
    expect(host.element.style.pointerEvents).toBe("auto");

    host.dispose();
    expect(root.children).toHaveLength(0);
  });

  it("restores adopted elementId nodes on dispose so remounting preserves DOM order", () => {
    const doc = createFakeDocument();
    const root = doc.createElement();
    const canvas = doc.createElement();
    const originParent = doc.createElement();
    const before = doc.createElement();
    const content = doc.createElement();
    const after = doc.createElement();
    originParent.append(before, content, after);
    doc.byId.set("screen-content", content);

    const hostA = createHtmlSurfaceHost({
      root,
      canvas,
      spec: makeSpec({ mode: "css3d" }),
    });
    expect(originParent.children).toEqual([before, after]);
    expect(content.parent).toBe(hostA.element);

    hostA.dispose();
    expect(originParent.children).toEqual([before, content, after]);

    const hostB = createHtmlSurfaceHost({
      root,
      canvas,
      spec: makeSpec({ mode: "css3d" }),
    });
    expect(content.parent).toBe(hostB.element);
    hostB.dispose();
    expect(originParent.children).toEqual([before, content, after]);
  });

  it("gates setInteractive(true) on visible && facingCamera in both modes", () => {
    const doc = createFakeDocument();
    const root = doc.createElement();
    const canvas: FakeElement & DrawableCanvasLike = doc.createElement();
    canvas.updateElementGeometry = vi.fn();

    const canvasHost = createHtmlSurfaceHost({
      root,
      canvas,
      spec: makeSpec(),
      capabilities: {
        supported: true,
        api: "webgl2",
        hasUpdateElementGeometry: true,
        hasRequestPaint: false,
      },
    });
    canvasHost.updateTransform({
      canvasTransform: {
        visible: true,
        facingCamera: false,
        matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
        domMatrixInit: { m11: 1, m22: 1, m33: 1, m44: 1 },
      },
    });
    expect(canvasHost.element.style.pointerEvents).toBe("none");
    canvasHost.setInteractive(true);
    expect(canvasHost.element.style.pointerEvents).toBe("none");
    canvasHost.dispose();

    const cssHost = createHtmlSurfaceHost({
      root,
      canvas,
      spec: makeSpec({ mode: "css3d" }),
    });
    cssHost.updateTransform({
      css3dTransform: {
        visible: false,
        facingCamera: true,
        cssTransform: "matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)",
        widthPx: 640,
        heightPx: 360,
        fovPx: 700,
      },
    });
    expect(cssHost.element.style.pointerEvents).toBe("none");
    cssHost.setInteractive(true);
    expect(cssHost.element.style.pointerEvents).toBe("none");
    cssHost.dispose();
  });

  it("uses doc.createElement('template') for inline HTML without relying on global document", () => {
    const doc = createFakeDocument();
    const root = doc.createElement();
    const canvas = doc.createElement();
    const host = createHtmlSurfaceHost({
      root,
      canvas,
      spec: makeSpec({ source: { kind: "inline", html: "<div>safe</div>" }, mode: "css3d" }),
    });
    expect(doc.createdTags).toContain("template");
    host.dispose();
  });
});
