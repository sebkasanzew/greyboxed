import { type HtmlSurfaceSpec, vec3Meters } from "@greyboxed/contracts";
import { describe, expect, it, vi } from "vitest";
import {
  detectHtmlInCanvasCapabilities,
  isSameOriginUrl,
  resolveHtmlSurfaceMode,
} from "../src/html-surface/mode";
import { type SanitizableAttribute, sanitizeNodeChildren } from "../src/html-surface/sanitize";

class FakeDomNode {
  readonly nodeType: number;
  readonly tagName: string;
  readonly childNodes: FakeDomNode[] = [];
  readonly attributes: SanitizableAttribute[] = [];
  parent: FakeDomNode | null = null;

  constructor(tagName: string, attrs: Record<string, string> = {}, nodeType = 1) {
    this.nodeType = nodeType;
    this.tagName = tagName;
    for (const [name, value] of Object.entries(attrs)) {
      this.attributes.push({ name, value });
    }
  }

  append(...children: FakeDomNode[]): this {
    for (const child of children) {
      child.parent = this;
      this.childNodes.push(child);
    }
    return this;
  }

  getAttribute(name: string): string | null {
    const found = this.attributes.find((attr) => attr.name.toLowerCase() === name.toLowerCase());
    return found?.value ?? null;
  }

  removeAttribute(name: string): void {
    const idx = this.attributes.findIndex((attr) => attr.name === name);
    if (idx >= 0) this.attributes.splice(idx, 1);
  }

  remove(): void {
    if (this.parent === null) return;
    const idx = this.parent.childNodes.indexOf(this);
    if (idx >= 0) this.parent.childNodes.splice(idx, 1);
    this.parent = null;
  }
}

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

    const webgpuQueueCanvas = {
      updateElementGeometry: vi.fn(),
      requestPaint: vi.fn(),
      getContext: () => ({}),
    };
    expect(
      detectHtmlInCanvasCapabilities(webgpuQueueCanvas, "webgpu", {
        webgpuDevice: { queue: { drawElementImageToTexture: vi.fn() } },
      }),
    ).toEqual({
      supported: true,
      api: "webgpu",
      hasUpdateElementGeometry: true,
      hasRequestPaint: true,
    });

    expect(
      detectHtmlInCanvasCapabilities(webgpuQueueCanvas, "webgpu", {
        queue: { drawElementImageToTexture: vi.fn() },
      }).supported,
    ).toBe(true);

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

describe("HtmlSurface inline HTML sanitizer", () => {
  it("strips dangerous tags, event handlers, srcdoc, and unsafe URLs via allowlist", () => {
    const root = new FakeDomNode("template");
    const img = new FakeDomNode("IMG", { src: "x", onerror: "alert(1)" });
    const link = new FakeDomNode("A", { href: "java\tscript:alert(1)" });
    const iframe = new FakeDomNode("IFRAME", { src: "https://evil.example" });
    const script = new FakeDomNode("SCRIPT");
    const svg = new FakeDomNode("SVG", { onload: "alert(1)" }).append(new FakeDomNode("CIRCLE"));
    const safeDataImg = new FakeDomNode("IMG", {
      src: "data:image/png;base64,iVBORw0KGgo=",
      alt: "logo",
    });
    const badDataImg = new FakeDomNode("IMG", {
      src: "data:text/html,<script>alert(1)</script>",
    });
    const form = new FakeDomNode("FORM", { action: "javascript:alert(1)" }).append(
      new FakeDomNode("BUTTON", { formaction: "java\nscript:alert(1)", onclick: "bad()" }),
    );
    const srcdocDiv = new FakeDomNode("DIV", { srcdoc: "<script>alert(1)</script>" });

    root.append(img, link, iframe, script, svg, safeDataImg, badDataImg, form, srcdocDiv);
    sanitizeNodeChildren(root);

    expect(root.childNodes.map((node) => node.tagName)).toEqual([
      "IMG",
      "A",
      "SVG",
      "IMG",
      "IMG",
      "FORM",
      "DIV",
    ]);
    expect(img.getAttribute("onerror")).toBeNull();
    expect(img.getAttribute("src")).toBe("x");
    expect(link.getAttribute("href")).toBeNull();
    expect(svg.getAttribute("onload")).toBeNull();
    expect(svg.childNodes).toHaveLength(1);
    expect(safeDataImg.getAttribute("src")).toBe("data:image/png;base64,iVBORw0KGgo=");
    expect(badDataImg.getAttribute("src")).toBeNull();
    expect(form.getAttribute("action")).toBeNull();
    expect(form.childNodes[0]?.getAttribute("formaction")).toBeNull();
    expect(form.childNodes[0]?.getAttribute("onclick")).toBeNull();
    expect(srcdocDiv.getAttribute("srcdoc")).toBeNull();
  });
});
