import { describe, expect, expectTypeOf, it, vi } from "vitest";
import {
  createLogger,
  DEFAULT_GAME_CONFIG,
  DEFAULT_LEVEL_CONFIG,
  type EntityId,
  entityId,
  GameConfigSchema,
  InputFrameSchema,
  LevelConfigSchema,
  type Meters,
  type MetersPerSecond,
  meters,
  metersPerSecond,
  parseClientEnv,
  type Radians,
  ReplaySchema,
  radians,
  SaveStateSchema,
  type Seconds,
  type Seed,
  seconds,
  seed,
  type Tick,
  tick,
  type Vec3Meters,
  type Vec3MetersPerSecond,
  vec3Meters,
  vec3MetersPerSecond,
} from "../src";

describe("branded unit constructors and type safety", () => {
  it("constructs valid branded units and vectors", () => {
    const distance = meters(3.5);
    const speed = metersPerSecond(7);
    const duration = seconds(0.016);
    const angle = radians(Math.PI / 2);
    const currentTick = tick(42);
    const id = entityId("  player-1  ");
    const runSeed = seed(1337);
    const pos = vec3Meters(1, 2, 3);
    const vel = vec3MetersPerSecond(4, 5, 6);

    expect(distance).toBe(3.5);
    expect(speed).toBe(7);
    expect(duration).toBe(0.016);
    expect(angle).toBeCloseTo(Math.PI / 2);
    expect(currentTick).toBe(42);
    expect(id).toBe("player-1");
    expect(runSeed).toBe(1337);
    expect(pos).toEqual({ x: 1, y: 2, z: 3 });
    expect(vel).toEqual({ x: 4, y: 5, z: 6 });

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

describe("schemas and env parser", () => {
  it("parses default level, game, replay, and save schemas", () => {
    expect(LevelConfigSchema.parse(DEFAULT_LEVEL_CONFIG)).toEqual(DEFAULT_LEVEL_CONFIG);
    expect(GameConfigSchema.parse(DEFAULT_GAME_CONFIG)).toEqual(DEFAULT_GAME_CONFIG);
    const frame = InputFrameSchema.parse({
      tick: 0,
      intent: { moveX: 0.5, moveZ: -1, jump: true, reset: false },
    });
    expect(frame.tick).toBe(0);

    const replay = ReplaySchema.parse({
      header: {
        seed: 1337,
        levelId: "greybox-level",
        tickRate: 60,
        physicsAdapter: { id: "rapier3d-deterministic", version: "0.21.0" },
      },
      frames: [frame],
    });
    expect(replay.frames).toHaveLength(1);

    const save = SaveStateSchema.parse({
      version: 1,
      tick: 12,
      seed: 42,
      playerPosition: { x: 1, y: 2, z: 3 },
    });
    expect(save.tick).toBe(12);
  });

  it("parses client env with defaults and explicit overrides", () => {
    const defaults = parseClientEnv({});
    expect(defaults).toEqual({
      VITE_GAME_DEBUG: true,
      VITE_RENDER_BACKEND: "auto",
      VITE_SIM_RUNTIME: "local",
      VITE_DEFAULT_SEED: 1337,
    });

    const explicit = parseClientEnv({
      VITE_GAME_DEBUG: "false",
      VITE_RENDER_BACKEND: "webgl2",
      VITE_SIM_RUNTIME: "worker",
      VITE_DEFAULT_SEED: "99",
    });
    expect(explicit).toEqual({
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
