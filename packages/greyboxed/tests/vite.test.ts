import { describe, expect, it } from "vitest";
import { defineConfig } from "../src/index";
import { greyboxedVitePlugin } from "../src/vite";

describe("greyboxedVitePlugin", () => {
  it("provides ES worker format, Three.js dedupe, Rapier exclude, and rapier chunk splitting", () => {
    const plugin = greyboxedVitePlugin({
      config: defineConfig({
        id: "my-game",
        appName: "My Game",
        sim: { runtime: "worker", seed: 77 },
        render: { backend: "webgl2" },
      }),
    });

    expect(plugin.name).toBe("greyboxed");
    const config = plugin.config();

    expect(config.worker?.format).toBe("es");
    expect(config.resolve?.dedupe).toEqual(["three"]);
    expect(config.optimizeDeps?.exclude).toContain("@dimforge/rapier3d-deterministic-compat");
    expect(config.build?.target).toBe("es2023");
    expect(config.build?.chunkSizeWarningLimit).toBe(Number.POSITIVE_INFINITY);

    const groups = config.build?.rolldownOptions?.output;
    expect(groups).toBeDefined();
    expect(config.define?.["__GREYBOXED_CONFIG__"]).toContain('"id":"my-game"');
  });

  it("omits __GREYBOXED_CONFIG__ define when no config is passed", () => {
    const plugin = greyboxedVitePlugin();
    const config = plugin.config();
    expect(config.define).toBeUndefined();
  });
});
