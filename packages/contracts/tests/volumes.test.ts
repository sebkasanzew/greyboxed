import { describe, expect, it } from "vitest";
import {
  DEFAULT_LEVEL_CONFIG,
  IDENTITY_QUAT,
  KinematicPlatformSpecSchema,
  LevelConfigSchema,
  TriggerKindSchema,
  TriggerVolumeSchema,
} from "../src";

describe("trigger volumes and kinematic platforms schemas", () => {
  it("parses trigger volumes, kinematic platforms, and defaults empty arrays on levels", () => {
    expect(TriggerKindSchema.parse("goal")).toBe("goal");
    expect(TriggerKindSchema.parse("hazard")).toBe("hazard");
    expect(TriggerKindSchema.parse("checkpoint")).toBe("checkpoint");
    expect(() => TriggerKindSchema.parse("portal")).toThrow();

    const trigger = TriggerVolumeSchema.parse({
      id: "goal-zone",
      kind: "goal",
      position: { x: 0, y: 1, z: -5 },
      collider: { shape: "box", halfExtents: { x: 1, y: 1, z: 1 } },
    });
    expect(trigger.id).toBe("goal-zone");
    expect(trigger.rotation).toEqual(IDENTITY_QUAT);

    const platform = KinematicPlatformSpecSchema.parse({
      id: "lift-1",
      origin: { x: 0, y: 0.5, z: 0 },
      travelOffset: { x: 4, y: 0, z: 0 },
      periodTicks: 120,
      collider: { shape: "box", halfExtents: { x: 1.5, y: 0.25, z: 1.5 } },
      visual: {
        shape: "box",
        halfExtents: { x: 1.5, y: 0.25, z: 1.5 },
        colorHex: 0x64748b,
      },
    });
    expect(platform.id).toBe("lift-1");
    expect(platform.periodTicks).toBe(120);

    expect(() =>
      KinematicPlatformSpecSchema.parse({
        id: "bad-lift",
        origin: { x: 0, y: 0, z: 0 },
        travelOffset: { x: 1, y: 0, z: 0 },
        periodTicks: 1,
        collider: { shape: "box", halfExtents: { x: 1, y: 0.25, z: 1 } },
        visual: { shape: "box", halfExtents: { x: 1, y: 0.25, z: 1 } },
      }),
    ).toThrow();

    expect(DEFAULT_LEVEL_CONFIG.triggerVolumes).toEqual([]);
    expect(DEFAULT_LEVEL_CONFIG.kinematicPlatforms).toEqual([]);
    const parsedLevel = LevelConfigSchema.parse({
      id: "minimal-level",
      staticObjects: [],
      props: [],
    });
    expect(parsedLevel.triggerVolumes).toEqual([]);
    expect(parsedLevel.kinematicPlatforms).toEqual([]);
  });
});
