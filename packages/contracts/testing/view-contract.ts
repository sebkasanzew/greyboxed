import { describe, expect, it } from "vitest";
import {
  DEFAULT_LEVEL_CONFIG,
  entityId,
  IDENTITY_QUAT,
  type LevelConfig,
  meters,
  PLAYER_ENTITY_ID,
  PLAYER_HALF_EXTENT,
  type RenderFrame,
  tick,
  vec3Meters,
  vec3MetersPerSecond,
} from "../src";

export interface ViewContractTarget {
  applyFrame(frame: RenderFrame): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

export function runViewContract(
  name: string,
  createView: (level: LevelConfig) => ViewContractTarget,
): void {
  describe(`RenderViewPort contract: ${name}`, () => {
    it("applies frames with entity additions and removals and handles resize/dispose", () => {
      const view = createView(DEFAULT_LEVEL_CONFIG);
      const propId = entityId("contract-prop");

      const frame1: RenderFrame = {
        tick: tick(1),
        alpha: 0.5,
        entities: [
          {
            kind: "player",
            id: PLAYER_ENTITY_ID,
            position: vec3Meters(1, 0.5, -2),
            velocity: vec3MetersPerSecond(2, 0, 0),
            rotation: IDENTITY_QUAT,
            halfExtent: PLAYER_HALF_EXTENT,
            grounded: true,
          },
          {
            kind: "prop",
            id: propId,
            position: vec3Meters(-3, 0.6, -4),
            velocity: vec3MetersPerSecond(0, 0, 0),
            rotation: IDENTITY_QUAT,
            halfExtent: meters(0.6),
          },
        ],
      };

      const frame2: RenderFrame = {
        tick: tick(2),
        alpha: 1,
        entities: [
          {
            kind: "player",
            id: PLAYER_ENTITY_ID,
            position: vec3Meters(2, 0.5, -2),
            velocity: vec3MetersPerSecond(2, 0, 0),
            rotation: IDENTITY_QUAT,
            halfExtent: PLAYER_HALF_EXTENT,
            grounded: true,
          },
        ],
      };

      expect(() => {
        view.resize(0, 0);
        view.resize(-10, 600);
        view.resize(1280, 720);
        view.applyFrame(frame1);
        view.applyFrame(frame2);
        view.dispose();
      }).not.toThrow();
    });
  });
}
