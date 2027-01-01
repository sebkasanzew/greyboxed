import {
  DEFAULT_SEED,
  entityId,
  GROUND_ENTITY_ID,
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

function expectMismatch(fn: () => unknown, pattern: RegExp): void {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(CheckpointMismatchError);
  if (caught instanceof CheckpointMismatchError) {
    expect(caught.name).toBe("CheckpointMismatchError");
    expect(caught.message).toMatch(pattern);
  }
}

describe("checkpoint codec and guards", () => {
  it("round-trips bytes of lengths 0..6 across all base64 padding cases", () => {
    const samples: ReadonlyArray<readonly [Uint8Array, string]> = [
      [new Uint8Array([]), ""],
      [new Uint8Array([0x66]), "Zg=="],
      [new Uint8Array([0x66, 0x6f]), "Zm8="],
      [new Uint8Array([0x66, 0x6f, 0x6f]), "Zm9v"],
      [new Uint8Array([0x00, 0xff, 0x80, 0x7f]), "AP+Afw=="],
      [new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x42]), "3q2+70I="],
      [new Uint8Array([0x01, 0x02, 0x03, 0x04, 0x05, 0x06]), "AQIDBAUG"],
    ];

    for (const [bytes, expectedBase64] of samples) {
      const encoded = encodeBytesToBase64(bytes);
      expect(encoded).toBe(expectedBase64);
      const decoded = decodeBase64ToBytes(encoded);
      expect(decoded).toEqual(bytes);
      expect(decoded.byteLength).toBe(bytes.byteLength);
    }

    const view = new Uint8Array([0x00, 0x66, 0x6f, 0x6f, 0xff]).subarray(1, 4);
    expect(encodeBytesToBase64(view)).toBe("Zm9v");
  });

  it("rejects malformed base64 strings, whitespace, non-canonical padding, and non-ASCII bytes", () => {
    const cases: ReadonlyArray<readonly [string, RegExp]> = [
      ["a", /Invalid base64 length: 1/],
      ["abc", /Invalid base64 length: 3/],
      ["==== ", /Invalid base64 length: 5/],
      ["Zm9v=", /Invalid base64 length: 5/],
      ["Zm8==", /Invalid base64 length: 5/],
      ["Zg==\n", /Invalid base64 length: 5/],
      ["    ", /whitespace is not allowed/],
      [" Zg=", /whitespace is not allowed/],
      ["Zm 9", /whitespace is not allowed/],
      ["Zm\t9", /whitespace is not allowed/],
      ["Zg\n=", /whitespace is not allowed/],
      ["\u00a0AAA", /whitespace is not allowed/],
      ["ab=c", /cannot be part of a valid base64 string/],
      ["a===", /cannot be part of a valid base64 string/],
      ["ab$=", /cannot be part of a valid base64 string/],
      ["====", /cannot be part of a valid base64 string/],
      ["Z===", /cannot be part of a valid base64 string/],
      ["Zg=A", /cannot be part of a valid base64 string/],
      ["AA=A", /cannot be part of a valid base64 string/],
      ["A=AA", /cannot be part of a valid base64 string/],
      ["\u0080AAA", /cannot be part of a valid base64 string/],
      ["éAAA", /cannot be part of a valid base64 string/],
      ["Zh==", /non-zero padding bits/],
      ["AB==", /non-zero padding bits/],
      ["Zm9=", /non-zero padding bits/],
      ["AAB=", /non-zero padding bits/],
    ];
    for (const [input, pattern] of cases) {
      expectMismatch(() => decodeBase64ToBytes(input), pattern);
    }
    expect(decodeBase64ToBytes("AA==")).toEqual(new Uint8Array([0x00]));
    expect(decodeBase64ToBytes("AAA=")).toEqual(new Uint8Array([0x00, 0x00]));
  });

  it("throws CheckpointMismatchError when dynamic handles are missing for a registered entity", () => {
    expectMismatch(
      () =>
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
      /Missing physics handles for dynamic entity "orphan"/,
    );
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
      const decoyPlayer = {
        id: entityId("decoy"),
        visual: { shape: "sphere" as const, radius: meters(0.3), colorHex: 0xffffff },
        state: {
          kind: "player" as const,
          grounded: true,
          lookYaw: radians(0),
          lookPitch: radians(0),
        },
        bodyHandle: 0,
        colliderHandle: 0,
      };
      const badCases: ReadonlyArray<readonly [typeof valid, RegExp]> = [
        [
          { ...valid, levelId: "other-level" },
          /Checkpoint level mismatch: expected greybox-level, received other-level/,
        ],
        [{ ...valid, tickRate: 30 }, /Checkpoint tickRate mismatch: expected 60, received 30/],
        [
          { ...valid, physicsRuntime: { id: "jolt", version: RAPIER_PHYSICS_RUNTIME.version } },
          /Checkpoint physics runtime mismatch: expected rapier3d-deterministic@.*, received jolt@/,
        ],
        [
          { ...valid, physicsRuntime: { id: RAPIER_PHYSICS_RUNTIME.id, version: "99.0.0" } },
          /Checkpoint physics runtime mismatch: .*received rapier3d-deterministic@99\.0\.0/,
        ],
        [{ ...valid, rapierSnapshotBase64: "abc" }, /Invalid base64 length: 3/],
        [
          { ...valid, rapierSnapshotBase64: encodeBytesToBase64(new Uint8Array([1, 2, 3, 4])) },
          /Failed to restore Rapier snapshot: corrupt binary data/,
        ],
        [
          { ...valid, entities: valid.entities.filter((e) => e.id !== PLAYER_ENTITY_ID) },
          new RegExp(`Checkpoint is missing required player entity "${PLAYER_ENTITY_ID}"`),
        ],
        [
          {
            ...valid,
            entities: [decoyPlayer, ...valid.entities.filter((e) => e.id !== PLAYER_ENTITY_ID)],
          },
          new RegExp(`Checkpoint is missing required player entity "${PLAYER_ENTITY_ID}"`),
        ],
        [
          {
            ...valid,
            entities: valid.entities.map((e) =>
              e.id === PLAYER_ENTITY_ID ? { ...e, state: { kind: "prop" as const } } : e,
            ),
          },
          new RegExp(`Checkpoint is missing required player entity "${PLAYER_ENTITY_ID}"`),
        ],
        [
          {
            ...valid,
            fixedBodies: valid.fixedBodies.map((b, i) =>
              i === 0 ? { ...b, bodyHandle: 99999 } : b,
            ),
          },
          new RegExp(
            `Checkpoint handle mismatch for fixed entity "${GROUND_ENTITY_ID}" \\(body=99999,`,
          ),
        ],
        [
          {
            ...valid,
            entities: valid.entities.map((e) =>
              e.id === PLAYER_ENTITY_ID ? { ...e, bodyHandle: 99999 } : e,
            ),
          },
          new RegExp(
            `Checkpoint handle mismatch for dynamic entity "${PLAYER_ENTITY_ID}" \\(body=99999,`,
          ),
        ],
        [
          {
            ...valid,
            entities: valid.entities.map((e) =>
              e.id === PLAYER_ENTITY_ID ? { ...e, colliderHandle: 99999 } : e,
            ),
          },
          new RegExp(
            `Checkpoint handle mismatch for dynamic entity "${PLAYER_ENTITY_ID}" \\(.*collider=99999\\)`,
          ),
        ],
      ];
      for (const [bad, pattern] of badCases) {
        expectMismatch(() => world.restoreCheckpoint(bad), pattern);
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
