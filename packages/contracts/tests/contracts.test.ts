import { describe, expect, expectTypeOf, it, vi } from "vitest";
import {
  assertGlbUrl,
  createLogger,
  DEFAULT_GAME_CONFIG,
  DEFAULT_LEVEL_CONFIG,
  type EntityId,
  entityId,
  GameConfigSchema,
  IDENTITY_QUAT,
  InputFrameSchema,
  isPlayerEntity,
  LevelColliderManifestSchema,
  LevelConfigSchema,
  type Meters,
  type MetersPerSecond,
  mergeColliderManifestIntoLevel,
  meters,
  metersPerSecond,
  PLAYER_ENTITY_ID,
  parseClientEnv,
  type Radians,
  ReplaySchema,
  radians,
  type Seconds,
  type Seed,
  seconds,
  seed,
  selectPrimaryPlayer,
  type Tick,
  tick,
  type Vec3Meters,
  type Vec3MetersPerSecond,
  vec3Meters,
  vec3MetersPerSecond,
  yawToQuat,
} from "../src";
import { NullAudioView, runAudioViewContract } from "../testing";

describe("branded unit constructors and type safety", () => {
  it("constructs valid branded units, vectors, and yaw quaternions", () => {
    const distance = meters(3.5);
    const speed = metersPerSecond(7);
    const duration = seconds(0.016);
    const angle = radians(Math.PI / 2);
    const currentTick = tick(42);
    const id = entityId("  player-1  ");
    const runSeed = seed(1337);
    const pos = vec3Meters(1, 2, 3);
    const vel = vec3MetersPerSecond(4, 5, 6);
    const rot = yawToQuat(angle);

    expect(distance).toBe(3.5);
    expect(speed).toBe(7);
    expect(duration).toBe(0.016);
    expect(angle).toBeCloseTo(Math.PI / 2);
    expect(currentTick).toBe(42);
    expect(id).toBe("player-1");
    expect(runSeed).toBe(1337);
    expect(pos).toEqual({ x: 1, y: 2, z: 3 });
    expect(vel).toEqual({ x: 4, y: 5, z: 6 });
    expect(rot.y).toBeCloseTo(Math.SQRT1_2, 6);
    expect(rot.w).toBeCloseTo(Math.SQRT1_2, 6);

    expectTypeOf(distance).not.toEqualTypeOf<MetersPerSecond>();
    expectTypeOf(distance).not.toEqualTypeOf<Seconds>();
    expectTypeOf(distance).not.toEqualTypeOf<Radians>();
    expectTypeOf(distance).not.toEqualTypeOf<Tick>();
    expectTypeOf(distance).not.toEqualTypeOf<Seed>();
    expectTypeOf(pos).not.toEqualTypeOf<Vec3MetersPerSecond>();
    expectTypeOf(vel).not.toEqualTypeOf<Vec3Meters>();
    expectTypeOf(id).not.toEqualTypeOf<string>();
    expectTypeOf(distance).toEqualTypeOf<Meters>();
    expectTypeOf(currentTick).toEqualTypeOf<Tick>();
    expectTypeOf(id).toEqualTypeOf<EntityId>();
  });

  it("rejects invalid values", () => {
    expect(() => meters(Number.NaN)).toThrow(RangeError);
    expect(() => seconds(Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => radians(Number.NEGATIVE_INFINITY)).toThrow(RangeError);
    expect(() => metersPerSecond(Number.NaN)).toThrow(RangeError);
    expect(() => tick(-1)).toThrow(RangeError);
    expect(() => tick(1.5)).toThrow(RangeError);
    expect(() => entityId("   ")).toThrow(RangeError);
    expect(() => seed(-1)).toThrow(RangeError);
    expect(() => seed(0x1_0000_0000)).toThrow(RangeError);
    expect(() => seed(1.2)).toThrow(RangeError);
  });
});

describe("schemas, level manifests, and snapshot selectors", () => {
  it("parses default level, game, 3D input frames, replays, and collider manifests", () => {
    expect(LevelConfigSchema.parse(DEFAULT_LEVEL_CONFIG)).toEqual(DEFAULT_LEVEL_CONFIG);
    expect(GameConfigSchema.parse(DEFAULT_GAME_CONFIG)).toEqual(DEFAULT_GAME_CONFIG);
    expect(assertGlbUrl("/assets/crate.glb?v=1#mesh")).toBe("/assets/crate.glb?v=1#mesh");
    expect(() => assertGlbUrl("/assets/crate.gltf")).toThrow(/Expected optimized \.glb/);

    const frame = InputFrameSchema.parse({
      tick: 0,
      intent: { moveX: 0.5, moveZ: -1, lookYaw: 0.3, lookPitch: -0.2, jump: true, reset: false },
    });
    expect(frame.tick).toBe(0);
    expect(frame.intent.lookYaw).toBeCloseTo(0.3);
    expect(frame.intent.interact).toBe(false);

    const interactFrame = InputFrameSchema.parse({
      tick: 1,
      intent: { moveX: 0, moveZ: 0, jump: false, reset: false, interact: true },
    });
    expect(interactFrame.intent.interact).toBe(true);

    const replay = ReplaySchema.parse({
      header: {
        seed: 1337,
        levelId: "greybox-level",
        tickRate: 60,
        physicsRuntime: { id: "rapier3d-deterministic", version: "0.21.0" },
      },
      frames: [frame],
    });
    expect(replay.frames).toHaveLength(1);

    const manifest = LevelColliderManifestSchema.parse({
      version: 1,
      playerSpawn: { x: 1, y: 3, z: -1 },
      staticObjects: [
        {
          id: "ramp-glb",
          position: { x: 2, y: 0, z: -3 },
          collider: {
            shape: "trimesh",
            vertices: [0, 0, 0, 1, 0, 0, 0, 1, 1],
            indices: [0, 1, 2],
          },
          visual: {
            shape: "glb",
            url: "/assets/ramp.glb",
          },
        },
      ],
    });
    const merged = mergeColliderManifestIntoLevel(DEFAULT_LEVEL_CONFIG, manifest);
    expect(merged.playerSpawn).toEqual(vec3Meters(1, 3, -1));
    expect(merged.staticObjects).toHaveLength(DEFAULT_LEVEL_CONFIG.staticObjects.length + 1);
  });

  it("narrows primary player entities and parses client env", () => {
    const propEntity = {
      id: entityId("prop-1"),
      position: vec3Meters(0, 1, 0),
      velocity: vec3MetersPerSecond(0, 0, 0),
      rotation: IDENTITY_QUAT,
      visual: { shape: "sphere" as const, radius: meters(0.5), colorHex: 0xffffff },
      state: { kind: "prop" as const },
    };
    const playerEntity = {
      id: PLAYER_ENTITY_ID,
      position: vec3Meters(1, 2, 3),
      velocity: vec3MetersPerSecond(0, 0, 0),
      rotation: IDENTITY_QUAT,
      visual: {
        shape: "capsule" as const,
        halfHeight: meters(0.25),
        radius: meters(0.35),
        colorHex: 0x38bdf8,
      },
      state: {
        kind: "player" as const,
        grounded: true,
        lookYaw: radians(0),
        lookPitch: radians(0),
      },
    };
    const entities = [propEntity, playerEntity];
    expect(isPlayerEntity(propEntity)).toBe(false);
    expect(selectPrimaryPlayer(entities)?.id).toBe(PLAYER_ENTITY_ID);
    expect(selectPrimaryPlayer([propEntity])).toBeUndefined();

    expect(parseClientEnv({})).toEqual({
      VITE_GAME_DEBUG: true,
      VITE_RENDER_BACKEND: "auto",
      VITE_SIM_RUNTIME: "local",
      VITE_DEFAULT_SEED: 1337,
    });
    expect(
      parseClientEnv({
        VITE_GAME_DEBUG: "false",
        VITE_RENDER_BACKEND: "webgl2",
        VITE_SIM_RUNTIME: "worker",
        VITE_DEFAULT_SEED: "99",
      }),
    ).toEqual({
      VITE_GAME_DEBUG: false,
      VITE_RENDER_BACKEND: "webgl2",
      VITE_SIM_RUNTIME: "worker",
      VITE_DEFAULT_SEED: 99,
    });
  });
});

describe("createLogger", () => {
  it("gates info/warn on enabled while always forwarding errors", () => {
    const sink = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const quiet = createLogger({ enabled: false, namespace: "sim", sink });
    quiet.info("hello");
    quiet.warn("careful");
    quiet.error("boom");
    expect(sink.info).not.toHaveBeenCalled();
    expect(sink.warn).not.toHaveBeenCalled();
    expect(sink.error).toHaveBeenCalledWith("[sim] boom");

    const loud = createLogger({ enabled: true, namespace: "app", sink });
    loud.info("started", { ok: true });
    loud.warn("slow");
    expect(sink.info).toHaveBeenCalledWith("[app] started", { ok: true });
    expect(sink.warn).toHaveBeenCalledWith("[app] slow");
  });
});

runAudioViewContract("NullAudioView", () => new NullAudioView());

describe("NullAudioView tracking", () => {
  it("records applied frame count, emitted events, and disposed state", () => {
    const view = new NullAudioView();
    view.applyFrame({
      tick: tick(5),
      alpha: 1,
      dtSeconds: seconds(1 / 60),
      entities: [],
      events: [{ tick: tick(5), type: "world_reset" }],
    });
    expect(view.frameCount).toBe(1);
    expect(view.emittedEvents).toEqual([{ tick: tick(5), type: "world_reset" }]);
    expect(view.disposed).toBe(false);
    view.dispose();
    expect(view.disposed).toBe(true);
  });
});
