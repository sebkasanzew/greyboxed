import {
  DEFAULT_SEED,
  entityId,
  meters,
  PLAYER_ENTITY_ID,
  radians,
  tick,
} from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import { createInputFrame, hashSnapshot, RAPIER_PHYSICS_RUNTIME, SimulationWorld } from "../src";
import {
  buildCheckpointEntities,
  CheckpointMismatchError,
  decodeBase64ToBytes,
  encodeBytesToBase64,
} from "../src/checkpoint";

describe("checkpoint codec and guards", () => {
  it("round-trips bytes of lengths 0..5 across all base64 padding cases", () => {
    const samples: ReadonlyArray<readonly [Uint8Array, string]> = [
      [new Uint8Array([]), ""],
      [new Uint8Array([0x66]), "Zg=="],
      [new Uint8Array([0x66, 0x6f]), "Zm8="],
      [new Uint8Array([0x66, 0x6f, 0x6f]), "Zm9v"],
      [new Uint8Array([0x00, 0xff, 0x80, 0x7f]), "AP+Afw=="],
      [new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x42]), "3q2+70I="],
    ];

    for (const [bytes, expectedBase64] of samples) {
      const encoded = encodeBytesToBase64(bytes);
      expect(encoded).toBe(expectedBase64);
      expect(decodeBase64ToBytes(encoded)).toEqual(bytes);
    }
  });

  it("rejects malformed base64 strings and non-ASCII bytes with CheckpointMismatchError", () => {
    const malformed = [
      "abc",
      "ab=c",
      "a===",
      "ab$=",
      "==== ",
      "Zm9v=",
      "====",
      "Zm8==",
      "Z===",
      "Zg=A",
      "AA=A",
      "A=AA",
      "éAAA",
    ];
    for (const input of malformed) {
      expect(() => decodeBase64ToBytes(input)).toThrow(CheckpointMismatchError);
    }
    expect(decodeBase64ToBytes("AA==")).toEqual(new Uint8Array([0x00]));
  });

  it("throws CheckpointMismatchError when dynamic handles are missing for a registered entity", () => {
    expect(() =>
      buildCheckpointEntities(
        [
          {
            id: entityId("orphan"),
            visual: { shape: "sphere", radius: meters(0.5), colorHex: 0xff0000 },
            state: { kind: "prop" },
          },
        ],
        new Map(),
      ),
    ).toThrow(CheckpointMismatchError);
  });

  it("rejects incompatible headers, missing player, bad handles, and corrupt bytes without mutating world", async () => {
    const world = await SimulationWorld.create({ seed: DEFAULT_SEED });
    try {
      world.step(
        createInputFrame(tick(0), {
          moveX: 0.5,
          moveZ: -0.5,
          lookYaw: radians(0.2),
          lookPitch: radians(0.1),
          jump: false,
          reset: false,
        }),
      );
      const valid = world.takeCheckpoint();
      const beforeHash = hashSnapshot(world.getSnapshot());
      const modifiedCursor = (valid.prngState + 12345) >>> 0;
      const badCases = [
        { ...valid, levelId: "other-level" },
        { ...valid, tickRate: 30 },
        { ...valid, physicsRuntime: { id: "jolt", version: RAPIER_PHYSICS_RUNTIME.version } },
        { ...valid, physicsRuntime: { id: RAPIER_PHYSICS_RUNTIME.id, version: "99.0.0" } },
        { ...valid, rapierSnapshotBase64: "abc" },
        { ...valid, rapierSnapshotBase64: encodeBytesToBase64(new Uint8Array([1, 2, 3, 4])) },
        { ...valid, entities: valid.entities.filter((e) => e.id !== PLAYER_ENTITY_ID) },
        {
          ...valid,
          entities: valid.entities.map((e) =>
            e.id === PLAYER_ENTITY_ID ? { ...e, state: { kind: "prop" as const } } : e,
          ),
        },
        {
          ...valid,
          fixedBodies: valid.fixedBodies.map((b, i) => (i === 0 ? { ...b, bodyHandle: 99999 } : b)),
        },
        {
          ...valid,
          entities: valid.entities.map((e) =>
            e.id === PLAYER_ENTITY_ID ? { ...e, colliderHandle: 99999 } : e,
          ),
        },
      ];
      for (const [index, bad] of badCases.entries()) {
        expect(() => world.restoreCheckpoint(bad), `badCases[${String(index)}]`).toThrow(
          CheckpointMismatchError,
        );
        expect(world.tick).toBe(1);
        expect(hashSnapshot(world.getSnapshot())).toBe(beforeHash);
      }
      await expect(SimulationWorld.fromCheckpoint({ ...valid, levelId: "nope" })).rejects.toThrow(
        CheckpointMismatchError,
      );
      world.restoreCheckpoint({ ...valid, prngState: modifiedCursor });
      expect(world.takeCheckpoint().prngState).toBe(modifiedCursor);
    } finally {
      world.dispose();
    }
  });
});
