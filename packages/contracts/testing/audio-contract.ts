import { describe, expect, it } from "vitest";
import {
  type AudioViewPort,
  type EntitySnapshot,
  entityId,
  FIXED_TIMESTEP_SECONDS,
  IDENTITY_QUAT,
  meters,
  metersPerSecond,
  PLAYER_CAPSULE_HALF_HEIGHT,
  PLAYER_CAPSULE_RADIUS,
  PLAYER_ENTITY_ID,
  type RenderFrame,
  radians,
  tick,
  vec3Meters,
  vec3MetersPerSecond,
} from "../src";

function makePlayer(x: number, y: number, z: number, yaw: number, pitch: number): EntitySnapshot {
  return {
    id: PLAYER_ENTITY_ID,
    position: vec3Meters(x, y, z),
    velocity: vec3MetersPerSecond(0, 0, 0),
    rotation: IDENTITY_QUAT,
    visual: {
      shape: "capsule",
      halfHeight: PLAYER_CAPSULE_HALF_HEIGHT,
      radius: PLAYER_CAPSULE_RADIUS,
      colorHex: 0x38bdf8,
    },
    state: {
      kind: "player",
      grounded: true,
      lookYaw: radians(yaw),
      lookPitch: radians(pitch),
    },
  };
}

function makeProp(id: string, x: number, y: number, z: number): EntitySnapshot {
  return {
    id: entityId(id),
    position: vec3Meters(x, y, z),
    velocity: vec3MetersPerSecond(0, 0, 0),
    rotation: IDENTITY_QUAT,
    visual: { shape: "sphere", radius: meters(0.5), colorHex: 0xf59e0b },
    state: { kind: "prop" },
  };
}

export function runAudioViewContract(name: string, createAudioView: () => AudioViewPort): void {
  describe(`AudioViewPort contract: ${name}`, () => {
    it("reports initial state, toggles mute, applies events and player movement, and throws after dispose", () => {
      const audio = createAudioView();
      const propA = makeProp("audio-prop-a", 2, 1, -4);
      const propB = makeProp("audio-prop-b", 6, 3, -8);

      expect(audio.backend.length).toBeGreaterThan(0);
      expect(audio.muted).toBe(false);

      audio.setMuted(true);
      expect(audio.muted).toBe(true);
      audio.setMuted(false);
      expect(audio.muted).toBe(false);

      const frame1: RenderFrame = {
        tick: tick(1),
        alpha: 1,
        dtSeconds: FIXED_TIMESTEP_SECONDS,
        entities: [makePlayer(0, 1, 0, 0, 0), propA, propB],
        events: [
          { tick: tick(1), type: "jumped", entityId: PLAYER_ENTITY_ID },
          {
            tick: tick(1),
            type: "landed",
            entityId: PLAYER_ENTITY_ID,
            impactSpeed: metersPerSecond(6),
          },
          { tick: tick(1), type: "collided", entityA: propA.id, entityB: propB.id },
        ],
      };

      const frame2: RenderFrame = {
        tick: tick(2),
        alpha: 0.5,
        dtSeconds: FIXED_TIMESTEP_SECONDS,
        entities: [makePlayer(3, 1.5, -2, Math.PI / 2, 0.2), propA],
        events: [{ tick: tick(2), type: "world_reset" }],
      };

      expect(() => {
        audio.applyFrame(frame1);
        audio.applyFrame(frame2);
        audio.dispose();
      }).not.toThrow();

      expect(() => audio.applyFrame(frame2)).toThrow();
    });
  });
}
