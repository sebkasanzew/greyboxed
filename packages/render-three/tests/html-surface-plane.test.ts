import { type HtmlSurfaceSpec, vec3Meters } from "@greyboxed/contracts";
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { createTvBezel } from "../src/html-surface-bezel";
import { HtmlSurfacePlane, syncCanvasTexture } from "../src/html-surface-plane";

function makeSpec(overrides: Partial<HtmlSurfaceSpec> = {}): HtmlSurfaceSpec {
  return {
    id: "tv-screen",
    position: vec3Meters(0, 1.5, -4),
    widthMeters: 2.4,
    heightMeters: 1.35,
    pixelWidth: 640,
    pixelHeight: 360,
    source: { kind: "inline", html: "<div>Hello TV</div>" },
    mode: "auto",
    interactive: true,
    ...overrides,
  };
}

function applyCssPerspectiveMatrix(
  cssMatrix: string,
  fovPx: number,
  vpW: number,
  vpH: number,
  px: number,
  py: number,
): readonly [number, number] {
  const match = cssMatrix.match(/matrix3d\(([^)]+)\)/);
  if (match === null || match[1] === undefined) {
    throw new Error(`Invalid CSS transform: ${cssMatrix}`);
  }
  const m = match[1].split(",").map(Number);
  const el = (i: number): number => m[i] ?? 0;
  const cx = el(0) * px + el(4) * py + el(12);
  const cy = el(1) * px + el(5) * py + el(13);
  const cz = el(2) * px + el(6) * py + el(14);
  const scale = fovPx / (fovPx - cz);
  return [vpW / 2 + cx * scale, vpH / 2 + cy * scale];
}

describe("HtmlSurfacePlane", () => {
  it("projects pixel corners identically in CSS3D and Three.js clip space", () => {
    const plane = new HtmlSurfacePlane(makeSpec(), { bezel: true });
    const camera = new THREE.PerspectiveCamera(50, 1280 / 720, 0.1, 100);
    camera.position.set(1.2, 1.8, 0.5);
    camera.lookAt(0, 1.5, -4);
    camera.updateMatrixWorld(true);

    const vpW = 1280;
    const vpH = 720;
    const css = plane.computeCss3dTransform(camera, vpW, vpH);

    expect(css.visible).toBe(true);
    expect(css.facingCamera).toBe(true);
    expect(css.widthPx).toBe(640);
    expect(css.heightPx).toBe(360);
    expect(css.cssTransform).toContain("perspective(");
    expect(css.cssTransform).toContain("matrix3d(");

    const localCorners: readonly (readonly [number, number, number, number])[] = [
      [0, 0, -1.2, 0.675],
      [640, 0, 1.2, 0.675],
      [640, 360, 1.2, -0.675],
      [0, 360, -1.2, -0.675],
    ];

    for (const [px, py, lx, ly] of localCorners) {
      const worldCorner = new THREE.Vector3(lx, ly, 0).applyMatrix4(plane.screenMesh.matrixWorld);
      const ndc = worldCorner.project(camera);
      const expectedX = ((ndc.x + 1) / 2) * vpW;
      const expectedY = ((1 - ndc.y) / 2) * vpH;
      const [actualX, actualY] = applyCssPerspectiveMatrix(
        css.cssTransform,
        css.fovPx,
        vpW,
        vpH,
        px,
        py,
      );
      expect(actualX).toBeCloseTo(expectedX, 1);
      expect(actualY).toBeCloseTo(expectedY, 1);
    }

    const canvas = plane.computeCanvasTransform(camera, vpW, vpH);
    expect(canvas.visible).toBe(true);
    expect(canvas.facingCamera).toBe(true);
    expect(canvas.matrix).toHaveLength(16);
    expect(canvas.domMatrixInit.m11).toBe(canvas.matrix[0]);

    plane.dispose();
  });

  it("detects screens behind the camera and facing away", () => {
    const plane = new HtmlSurfacePlane(makeSpec({ position: vec3Meters(0, 1.5, 4) }));
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100);
    camera.position.set(0, 1.5, 0);
    camera.lookAt(0, 1.5, -4);
    camera.updateMatrixWorld(true);

    const behind = plane.computeCss3dTransform(camera, 800, 600);
    expect(behind.visible).toBe(false);

    // Move camera behind the screen looking at its back face.
    camera.position.set(0, 1.5, 2);
    camera.lookAt(0, 1.5, 4);
    camera.updateMatrixWorld(true);
    const backface = plane.computeCanvasTransform(camera, 800, 600);
    expect(backface.visible).toBe(true);
    expect(backface.facingCamera).toBe(false);

    plane.dispose();
  });

  it("builds a standalone TV bezel and safely no-ops syncCanvasTexture when unsupported", () => {
    const bezel = createTvBezel(2.0, 1.125);
    expect(bezel.children.length).toBeGreaterThanOrEqual(3);

    expect(syncCanvasTexture(null, null)).toBe(false);
    expect(syncCanvasTexture({}, {})).toBe(false);

    const element = { offsetWidth: 640, offsetHeight: 360 };
    const queueDraw = vi.fn();
    expect(
      syncCanvasTexture({ queue: { drawElementImageToTexture: queueDraw } }, element, "gpu-tex"),
    ).toBe(true);
    expect(queueDraw).toHaveBeenCalledWith(
      { source: element },
      { texture: "gpu-tex", size: { width: 640, height: 360 } },
    );

    const contextDraw = vi.fn();
    expect(
      syncCanvasTexture({ drawElementImageToTexture: contextDraw }, element, "gpu-tex", {
        width: 320,
        height: 180,
      }),
    ).toBe(true);
    expect(contextDraw).toHaveBeenCalledWith(
      { source: element },
      { texture: "gpu-tex", size: { width: 320, height: 180 } },
    );

    // WebGL2 uses the 6-argument texElementSubImage2D signature (no format/type args).
    const texElementSubImage2D = vi.fn();
    expect(syncCanvasTexture({ texElementSubImage2D }, element)).toBe(true);
    expect(texElementSubImage2D).toHaveBeenCalledWith(0x0de1, 0, 0, 0, element, {
      width: 640,
      height: 360,
    });
    expect(texElementSubImage2D.mock.calls[0]).toHaveLength(6);

    // Gracefully no-op when size metadata is unavailable.
    expect(syncCanvasTexture({ texElementSubImage2D }, {})).toBe(false);
    expect(texElementSubImage2D).toHaveBeenCalledTimes(1);
  });
});
