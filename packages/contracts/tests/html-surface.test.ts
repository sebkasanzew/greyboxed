import { describe, expect, it } from "vitest";
import {
  HtmlSurfaceModeSchema,
  HtmlSurfaceSourceSchema,
  HtmlSurfaceSpecSchema,
} from "../src/html-surface";

describe("HtmlSurface contracts", () => {
  it("applies default mode and interactive flags for valid inline surface specs", () => {
    const parsed = HtmlSurfaceSpecSchema.parse({
      id: "tv-main",
      position: { x: 0, y: 1.5, z: -3 },
      widthMeters: 2.4,
      heightMeters: 1.35,
      pixelWidth: 640,
      pixelHeight: 360,
      source: {
        kind: "inline",
        html: "<button type='button'>Power</button>",
      },
    });

    expect(parsed.mode).toBe("auto");
    expect(parsed.interactive).toBe(true);
    expect(parsed.rotation).toBeUndefined();
    expect(parsed.source.kind).toBe("inline");
  });

  it("accepts inline elementId sources and relative/https iframe sources", () => {
    expect(
      HtmlSurfaceSourceSchema.parse({ kind: "inline", elementId: "screen-root" }),
    ).toMatchObject({ kind: "inline", elementId: "screen-root" });

    expect(
      HtmlSurfaceSourceSchema.parse({
        kind: "iframe",
        url: "/examples/tv-app.html",
        title: "TV App",
        sandbox: "allow-scripts allow-same-origin",
      }),
    ).toMatchObject({ kind: "iframe", url: "/examples/tv-app.html", title: "TV App" });

    expect(
      HtmlSurfaceSourceSchema.parse({
        kind: "iframe",
        url: "https://example.com/embed",
        title: "External Screen",
        allow: "fullscreen",
      }),
    ).toMatchObject({ kind: "iframe", url: "https://example.com/embed" });
  });

  it("accepts explicit mode overrides", () => {
    expect(HtmlSurfaceModeSchema.parse("auto")).toBe("auto");
    expect(HtmlSurfaceModeSchema.parse("canvas-texture")).toBe("canvas-texture");
    expect(HtmlSurfaceModeSchema.parse("css3d")).toBe("css3d");
  });

  it("rejects empty inline sources, unsafe URLs, and non-positive dimensions", () => {
    expect(HtmlSurfaceSourceSchema.safeParse({ kind: "inline" }).success).toBe(false);

    expect(
      HtmlSurfaceSourceSchema.safeParse({
        kind: "iframe",
        url: "javascript:alert(1)",
        title: "Unsafe",
      }).success,
    ).toBe(false);

    expect(
      HtmlSurfaceSourceSchema.safeParse({
        kind: "iframe",
        url: "data:text/html,<h1>Hi</h1>",
        title: "Data URI",
      }).success,
    ).toBe(false);

    expect(
      HtmlSurfaceSourceSchema.safeParse({
        kind: "iframe",
        url: "//evil.example/app",
        title: "Protocol Relative",
      }).success,
    ).toBe(false);

    expect(
      HtmlSurfaceSourceSchema.safeParse({
        kind: "iframe",
        url: "/\\evil.example/app",
        title: "Backslash Protocol Relative",
      }).success,
    ).toBe(false);

    expect(
      HtmlSurfaceSourceSchema.safeParse({
        kind: "iframe",
        url: "\\evil.example/app",
        title: "Leading Backslash",
      }).success,
    ).toBe(false);

    expect(
      HtmlSurfaceSourceSchema.safeParse({
        kind: "iframe",
        url: "java\tscript:alert(1)",
        title: "Tab Bypass",
      }).success,
    ).toBe(false);

    expect(
      HtmlSurfaceSourceSchema.safeParse({
        kind: "iframe",
        url: "java\nscript:alert(1)",
        title: "Newline Bypass",
      }).success,
    ).toBe(false);

    expect(
      HtmlSurfaceSourceSchema.safeParse({
        kind: "iframe",
        url: "java\rscript:alert(1)",
        title: "CR Bypass",
      }).success,
    ).toBe(false);

    expect(
      HtmlSurfaceSourceSchema.safeParse({
        kind: "iframe",
        url: "vbscript:msgbox(1)",
        title: "VBScript",
      }).success,
    ).toBe(false);

    expect(
      HtmlSurfaceSourceSchema.parse({
        kind: "iframe",
        url: "/tv-app.html",
        title: "Root Relative",
      }),
    ).toMatchObject({ kind: "iframe", url: "/tv-app.html" });

    expect(
      HtmlSurfaceSourceSchema.parse({
        kind: "iframe",
        url: "./app.html",
        title: "Dot Relative",
      }),
    ).toMatchObject({ kind: "iframe", url: "./app.html" });

    expect(
      HtmlSurfaceSourceSchema.parse({
        kind: "iframe",
        url: "https://example.com",
        title: "HTTPS URL",
      }),
    ).toMatchObject({ kind: "iframe", url: "https://example.com" });

    const base = {
      id: "tv-bad",
      position: { x: 0, y: 1, z: 0 },
      widthMeters: 2,
      heightMeters: 1,
      pixelWidth: 320,
      pixelHeight: 180,
      source: { kind: "inline" as const, html: "<div>hi</div>" },
    };

    expect(HtmlSurfaceSpecSchema.safeParse({ ...base, widthMeters: 0 }).success).toBe(false);
    expect(HtmlSurfaceSpecSchema.safeParse({ ...base, heightMeters: -1 }).success).toBe(false);
    expect(HtmlSurfaceSpecSchema.safeParse({ ...base, pixelWidth: 320.5 }).success).toBe(false);
    expect(HtmlSurfaceSpecSchema.safeParse({ ...base, pixelHeight: 0 }).success).toBe(false);
  });
});
