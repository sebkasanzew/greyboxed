import { DEFAULT_LEVEL_CONFIG, tick } from "@greyboxed/contracts";
import { NullRenderView, runViewContract } from "@greyboxed/contracts/testing";
import { describe, expect, it } from "vitest";
import { assertGlbUrl, GLTFAssetLoader, ThreeSceneView } from "../src";

runViewContract("ThreeSceneView", (level) => new ThreeSceneView(level));
runViewContract("NullRenderView", (level) => new NullRenderView(level));

describe("NullRenderView inspection", () => {
  it("tracks frames, viewport, and disposed state", () => {
    const view = new NullRenderView(DEFAULT_LEVEL_CONFIG);
    expect(view.frameCount).toBe(0);
    expect(view.lastFrame).toBeUndefined();
    expect(view.disposed).toBe(false);

    view.resize(800, 600);
    expect(view.viewport).toEqual({ width: 800, height: 600 });

    const frame = { tick: tick(1), alpha: 1, entities: [] };
    view.applyFrame(frame);
    expect(view.frameCount).toBe(1);
    expect(view.lastFrame).toEqual(frame);

    view.dispose();
    expect(view.disposed).toBe(true);
    expect(() => view.applyFrame(frame)).toThrow();
  });
});

describe("GLTFAssetLoader and assertGlbUrl", () => {
  it("accepts optimized .glb URLs including query/hash suffixes", () => {
    expect(assertGlbUrl("/assets/crate.glb")).toBe("/assets/crate.glb");
    expect(assertGlbUrl("/assets/CRATE.GLB?v=2#mesh")).toBe("/assets/CRATE.GLB?v=2#mesh");
  });

  it("rejects non-.glb URLs in assertGlbUrl and GLTFAssetLoader.loadGlb", () => {
    expect(() => assertGlbUrl("/assets/crate.gltf")).toThrow();
    expect(() => assertGlbUrl("/assets/crate.obj")).toThrow();

    const loader = new GLTFAssetLoader();
    expect(() => loader.loadGlb("/assets/crate.gltf")).toThrow();
  });
});
