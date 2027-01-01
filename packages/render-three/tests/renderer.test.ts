import { PerspectiveCamera, Scene } from "three";
import { describe, expect, it, vi } from "vitest";
import { type ShadowCapableRenderer, wrapRenderer } from "../src/renderer";

function createFakeRenderer(): {
  renderer: ShadowCapableRenderer;
  setSize: ReturnType<typeof vi.fn>;
  render: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
} {
  const render = vi.fn();
  const setSize = vi.fn();
  const dispose = vi.fn();
  return {
    renderer: {
      shadowMap: { enabled: false },
      render,
      setSize,
      dispose,
    },
    render,
    setSize,
    dispose,
  };
}

describe("wrapRenderer shadow parity", () => {
  it("enables shadowMap for both webgpu and webgl2 backends and forwards lifecycle calls", () => {
    for (const backend of ["webgpu", "webgl2"] as const) {
      const { renderer, render, setSize, dispose } = createFakeRenderer();
      expect(renderer.shadowMap.enabled).toBe(false);

      const wrapped = wrapRenderer(backend, renderer);
      expect(wrapped.backend).toBe(backend);
      expect(renderer.shadowMap.enabled).toBe(true);

      const scene = new Scene();
      const camera = new PerspectiveCamera();
      wrapped.render(scene, camera);
      expect(render).toHaveBeenCalledWith(scene, camera);

      wrapped.setSize(1280, 720);
      expect(setSize).toHaveBeenCalledWith(1280, 720, false);

      wrapped.dispose();
      expect(dispose).toHaveBeenCalledOnce();
    }
  });
});
