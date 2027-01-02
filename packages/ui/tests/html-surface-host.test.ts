import { type HtmlSurfaceSpec, vec3Meters } from "@greyboxed/contracts";
import { describe, expect, it, vi } from "vitest";
import type {
  SurfaceDocumentLike,
  SurfaceElementLike,
  SurfaceStyleLike,
} from "../src/html-surface/css3d";
import { createHtmlSurfaceHost } from "../src/html-surface/host";
import type { DrawableCanvasLike } from "../src/html-surface/mode";

function createStyle(): SurfaceStyleLike {
  return {
    position: "",
    inset: "",
    left: "",
    top: "",
    width: "",
    height: "",
    overflow: "",
    pointerEvents: "",
    transformStyle: "",
    transformOrigin: "",
    backfaceVisibility: "",
    willChange: "",
    visibility: "",
    transform: "",
    border: "",
    display: "",
  };
}

class FakeElement implements SurfaceElementLike<FakeElement> {
  readonly children: FakeElement[] = [];
  readonly attributes = new Map<string, string>();
  readonly dataset: Record<string, string | undefined> = {};
  readonly style: SurfaceStyleLike = createStyle();
  readonly listeners = new Map<string, Set<(event: Event) => void>>();
  className = "";
  parent: FakeElement | null = null;
  readonly ownerDocument: FakeDocument;

  constructor(doc: FakeDocument) {
    this.ownerDocument = doc;
  }

  append(...nodes: FakeElement[]): void {
    for (const node of nodes) {
      node.parent = this;
      this.children.push(node);
    }
  }

  remove(): void {
    if (this.parent === null) return;
    const idx = this.parent.children.indexOf(this);
    if (idx >= 0) this.parent.children.splice(idx, 1);
    this.parent = null;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  addEventListener(type: string, handler: (event: Event) => void): void {
    let set = this.listeners.get(type);
    if (set === undefined) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(handler);
  }

  removeEventListener(type: string, handler: (event: Event) => void): void {
    this.listeners.get(type)?.delete(handler);
  }

  dispatch(type: string, event: Event): void {
    for (const handler of this.listeners.get(type) ?? []) {
      handler(event);
    }
  }

  closest(selector: string): FakeElement | null {
    if (selector === "[data-surface-action]" && this.attributes.has("data-surface-action")) {
      return this;
    }
    return this.parent?.closest(selector) ?? null;
  }
}

class FakeDocument implements SurfaceDocumentLike<FakeElement> {
  readonly defaultView = { location: { origin: "http://localhost:5173" } };
  readonly byId = new Map<string, FakeElement>();

  createElement(): FakeElement {
    return new FakeElement(this);
  }

  getElementById(id: string): FakeElement | null {
    return this.byId.get(id) ?? null;
  }
}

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
    const doc = new FakeDocument();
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
    if (host.element instanceof FakeElement) {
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
    const doc = new FakeDocument();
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
});
