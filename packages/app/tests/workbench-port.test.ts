import {
  DEFAULT_LEVEL_CONFIG,
  entityId,
  meters,
  PLAYER_ENTITY_ID,
  radians,
  seconds,
  tick,
  vec3Meters,
  vec3MetersPerSecond,
} from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import {
  buildLevelStats,
  formatTelemetry,
  readPreferredTool,
} from "../src/dev-workbench/controller-helpers";
import { formatLintBadge } from "../src/dev-workbench/inspector-panels";
import {
  isWorkbenchVariantId,
  stepWorkbenchVariant,
  WORKBENCH_VARIANTS,
} from "../src/ui/workbench-port";

describe("replaceable dev workbench port & helpers", () => {
  it("validates and wraps across A/B/C/D prototype variants cleanly", () => {
    expect(WORKBENCH_VARIANTS).toEqual(["A", "B", "C", "D"]);
    expect(isWorkbenchVariantId("A")).toBe(true);
    expect(isWorkbenchVariantId("B")).toBe(true);
    expect(isWorkbenchVariantId("C")).toBe(true);
    expect(isWorkbenchVariantId("D")).toBe(true);
    expect(isWorkbenchVariantId("E")).toBe(false);
    expect(isWorkbenchVariantId(null)).toBe(false);

    expect(stepWorkbenchVariant("A", 1)).toBe("B");
    expect(stepWorkbenchVariant("B", 1)).toBe("C");
    expect(stepWorkbenchVariant("C", 1)).toBe("D");
    expect(stepWorkbenchVariant("D", 1)).toBe("A");
    expect(stepWorkbenchVariant("A", -1)).toBe("D");
    expect(stepWorkbenchVariant("D", -1)).toBe("C");
  });

  it("formats level stats, lint badges, preferred DCC tool, and empty/live telemetry", () => {
    const stats = buildLevelStats(DEFAULT_LEVEL_CONFIG);
    expect(stats.find(([key]) => key === "Static")?.[1]).toBe(
      String(DEFAULT_LEVEL_CONFIG.staticObjects.length),
    );
    expect(stats.find(([key]) => key === "Triggers")?.[1]).toBe("0");

    expect(formatLintBadge([])).toMatchObject({ text: "LINT OK (0)", compactText: "OK" });
    expect(
      formatLintBadge([{ code: "object-underground", severity: "warning", message: "low" }]),
    ).toMatchObject({ text: "LINT 0E / 1W", compactText: "1W" });
    expect(
      formatLintBadge([{ code: "spawn-out-of-bounds", severity: "error", message: "oob" }]),
    ).toMatchObject({ text: "LINT 1E / 0W", compactText: "1E" });

    expect(["blender", "godot", "ue5"]).toContain(readPreferredTool());

    expect(formatTelemetry(null, "none", "webgl2", "local")).toMatchObject({
      tick: 0,
      posText: "—",
      speedText: "—",
      groundedText: "—",
    });

    const live = formatTelemetry(
      {
        tick: tick(12),
        alpha: 1,
        dtSeconds: seconds(1 / 60),
        events: [],
        entities: [
          {
            id: entityId(PLAYER_ENTITY_ID),
            position: vec3Meters(1, 2, 3),
            velocity: vec3MetersPerSecond(3, 4, 0),
            rotation: { x: 0, y: 0, z: 0, w: 1 },
            visual: {
              shape: "capsule",
              halfHeight: meters(0.5),
              radius: meters(0.4),
              colorHex: 0x38bdf8,
            },
            state: {
              kind: "player",
              grounded: true,
              lookYaw: radians(0),
              lookPitch: radians(0),
            },
          },
        ],
      },
      "jumped@12",
      "webgl2",
      "local",
    );
    expect(live.tick).toBe(12);
    expect(live.speedText).toBe("5.00 m/s");
    expect(live.groundedText).toBe("yes");
    expect(live.eventText).toBe("jumped@12");
  });
});
