import { DEFAULT_LEVEL_CONFIG, entityId, PLAYER_ENTITY_ID, vec3Meters } from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import { deriveInteractiveEntities } from "../src/ui/scene-entity-overlay";
import { readEventDetail, readEventSource } from "../src/ui/scene-entity-primitive";

describe("ui adapter helpers", () => {
  it("always includes player-1 and bounds prop overlays to 8 total entities", () => {
    const manyProps = Array.from({ length: 12 }, (_, index) => ({
      id: entityId(`prop-${String(index)}`),
      position: vec3Meters(index, 1, 0),
      collider: { shape: "box" as const, halfExtents: vec3Meters(0.5, 0.5, 0.5) },
      visual: { shape: "box" as const, halfExtents: vec3Meters(0.5, 0.5, 0.5), colorHex: 0xffffff },
    }));

    const result = deriveInteractiveEntities({ ...DEFAULT_LEVEL_CONFIG, props: manyProps });
    expect(result).toHaveLength(8);
    expect(result[0]).toEqual({ id: PLAYER_ENTITY_ID, label: PLAYER_ENTITY_ID, kind: "player" });
    expect(result[7]).toEqual({ id: "prop-6", label: "prop-6", kind: "prop" });
  });

  it("extracts CustomEvent detail and falls back to programmatic source", () => {
    const custom = new CustomEvent("selectedchange", { detail: { value: true, source: "agent" } });
    expect(readEventDetail(custom)).toEqual({ value: true, source: "agent" });
    expect(readEventSource(readEventDetail(custom))).toBe("agent");
    expect(readEventDetail(new Event("plain"))).toEqual({});
    expect(readEventSource({})).toBe("programmatic");
  });
});
