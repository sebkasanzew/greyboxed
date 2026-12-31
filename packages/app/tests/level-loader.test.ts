import { DEFAULT_LEVEL_CONFIG, vec3Meters } from "@greyboxed/contracts";
import { describe, expect, it, vi } from "vitest";
import { loadRuntimeLevel } from "../src/level-loader";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("loadRuntimeLevel", () => {
  it("merges a valid collider manifest on HTTP 200", async () => {
    const fetchFn = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        jsonResponse({
          version: 1,
          playerSpawn: { x: 2, y: 3, z: -1 },
          staticObjects: [
            {
              id: "manifest-ramp",
              position: { x: 0, y: 0.5, z: -6 },
              collider: { shape: "box", halfExtents: { x: 1, y: 0.5, z: 2 } },
              visual: { shape: "glb", url: "/assets/ramp.glb" },
            },
          ],
        }),
      ),
    );

    const loaded = await loadRuntimeLevel(DEFAULT_LEVEL_CONFIG, {
      manifestUrl: "/assets/colliders.manifest.json",
      fetchFn,
    });

    expect(fetchFn).toHaveBeenCalledWith("/assets/colliders.manifest.json");
    expect(loaded.playerSpawn).toEqual(vec3Meters(2, 3, -1));
    expect(loaded.staticObjects).toHaveLength(DEFAULT_LEVEL_CONFIG.staticObjects.length + 1);
    expect(loaded.staticObjects.at(-1)?.id).toBe("manifest-ramp");
  });

  it("falls back to parsed baseLevel on HTTP 404 when manifestOptional defaults to true", async () => {
    const fetchFn = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response("Not Found", { status: 404 })),
    );

    const loaded = await loadRuntimeLevel(DEFAULT_LEVEL_CONFIG, {
      manifestUrl: "/assets/missing.manifest.json",
      fetchFn,
    });

    expect(loaded).toEqual(DEFAULT_LEVEL_CONFIG);
  });

  it("throws on HTTP 404 when manifestOptional is false", async () => {
    const fetchFn = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response("Not Found", { status: 404 })),
    );

    await expect(
      loadRuntimeLevel(DEFAULT_LEVEL_CONFIG, {
        manifestUrl: "/assets/missing.manifest.json",
        manifestOptional: false,
        fetchFn,
      }),
    ).rejects.toThrow(/404/);
  });

  it("throws explicitly on HTTP 500 even when manifestOptional is true", async () => {
    const fetchFn = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response("Server Error", { status: 500 })),
    );

    await expect(
      loadRuntimeLevel(DEFAULT_LEVEL_CONFIG, {
        manifestUrl: "/assets/broken.manifest.json",
        manifestOptional: true,
        fetchFn,
      }),
    ).rejects.toThrow(/500/);
  });

  it("throws on invalid JSON or invalid manifest schema", async () => {
    const invalidJsonFetch = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response("{not json", { status: 200 })),
    );
    await expect(
      loadRuntimeLevel(DEFAULT_LEVEL_CONFIG, {
        manifestUrl: "/assets/invalid-json.json",
        fetchFn: invalidJsonFetch,
      }),
    ).rejects.toThrow();

    const invalidSchemaFetch = vi.fn<typeof fetch>(() =>
      Promise.resolve(jsonResponse({ version: 2, staticObjects: [] })),
    );
    await expect(
      loadRuntimeLevel(DEFAULT_LEVEL_CONFIG, {
        manifestUrl: "/assets/invalid-schema.json",
        fetchFn: invalidSchemaFetch,
      }),
    ).rejects.toThrow();
  });

  it("returns parsed baseLevel without fetching when manifestUrl is omitted", async () => {
    const fetchFn = vi.fn<typeof fetch>();

    const loaded = await loadRuntimeLevel(DEFAULT_LEVEL_CONFIG, { fetchFn });

    expect(fetchFn).not.toHaveBeenCalled();
    expect(loaded).toEqual(DEFAULT_LEVEL_CONFIG);
  });

  it("rejects invalid baseLevel before calling fetch", async () => {
    const fetchFn = vi.fn<typeof fetch>();

    await expect(
      loadRuntimeLevel(
        { id: "   ", gravityY: 10, staticObjects: [], props: [] },
        { manifestUrl: "/assets/colliders.manifest.json", fetchFn },
      ),
    ).rejects.toThrow();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
