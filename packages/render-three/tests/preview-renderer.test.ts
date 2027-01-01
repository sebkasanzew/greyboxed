import { describe, expect, it, vi } from "vitest";
import { measureNonBlankCoverage, PREVIEW_BACKGROUND_RGB } from "../src/preview-renderer";
import {
  analyzeFramebufferPixels,
  type PixelReadableGlContext,
  SCENE_BACKGROUND_RGB,
} from "../src/scene-diagnostics";

function makeMockGl(pixels: Uint8Array): Pick<
  PixelReadableGlContext,
  "RGBA" | "UNSIGNED_BYTE" | "readPixels"
> & {
  readonly readPixels: ReturnType<typeof vi.fn>;
} {
  return {
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    readPixels: vi.fn((_x, _y, _w, _h, _fmt, _type, target: Uint8Array) => {
      target.set(pixels);
    }),
  };
}

function rgbaPixels(entries: readonly (readonly [number, number, number, number])[]): Uint8Array {
  const buf = new Uint8Array(entries.length * 4);
  entries.forEach(([r, g, b, a], idx) => {
    const offset = idx * 4;
    buf[offset] = r;
    buf[offset + 1] = g;
    buf[offset + 2] = b;
    buf[offset + 3] = a;
  });
  return buf;
}

describe("measureNonBlankCoverage", () => {
  it("returns 0 without reading pixels for non-positive dimensions", () => {
    const gl = makeMockGl(new Uint8Array(0));
    expect(measureNonBlankCoverage(gl, 0, 4)).toBe(0);
    expect(measureNonBlankCoverage(gl, 4, 0)).toBe(0);
    expect(measureNonBlankCoverage(gl, -1, 4)).toBe(0);
    expect(gl.readPixels).not.toHaveBeenCalled();
  });

  it("matches analyzeFramebufferPixels nonBackgroundRatio across blank, threshold, solid, and mixed buffers", () => {
    const [br, bg, bb] = PREVIEW_BACKGROUND_RGB;

    const blankPixels = rgbaPixels([
      [br, bg, bb, 255],
      [br + 6, bg + 6, bb + 6, 255], // Manhattan diff === 18 (not > 18)
    ]);
    expect(measureNonBlankCoverage(makeMockGl(blankPixels), 2, 1)).toBe(0);
    expect(measureNonBlankCoverage(makeMockGl(blankPixels), 2, 1)).toBe(
      analyzeFramebufferPixels(blankPixels, PREVIEW_BACKGROUND_RGB).nonBackgroundRatio,
    );

    const solidSceneBg = rgbaPixels([
      [SCENE_BACKGROUND_RGB[0], SCENE_BACKGROUND_RGB[1], SCENE_BACKGROUND_RGB[2], 255],
      [SCENE_BACKGROUND_RGB[0], SCENE_BACKGROUND_RGB[1], SCENE_BACKGROUND_RGB[2], 255],
    ]);
    // Uniform non-preview-bg buffer is blank by variance, yet nonBackgroundRatio stays 1.
    expect(analyzeFramebufferPixels(solidSceneBg, PREVIEW_BACKGROUND_RGB).isBlank).toBe(true);
    expect(measureNonBlankCoverage(makeMockGl(solidSceneBg), 2, 1)).toBe(1);
    expect(measureNonBlankCoverage(makeMockGl(solidSceneBg), 2, 1)).toBe(
      analyzeFramebufferPixels(solidSceneBg, PREVIEW_BACKGROUND_RGB).nonBackgroundRatio,
    );

    const mixedPixels = rgbaPixels([
      [br, bg, bb, 255],
      [br + 6, bg + 6, bb + 6, 255], // diff === 18 -> background
      [br + 7, bg + 6, bb + 6, 255], // diff === 19 -> non-background
      [255, 255, 255, 255], // non-background
    ]);
    const coverage = measureNonBlankCoverage(makeMockGl(mixedPixels), 2, 2);
    expect(coverage).toBe(0.5);
    expect(coverage).toBe(
      analyzeFramebufferPixels(mixedPixels, PREVIEW_BACKGROUND_RGB).nonBackgroundRatio,
    );
  });
});
