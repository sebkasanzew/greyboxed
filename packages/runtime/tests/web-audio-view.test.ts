import {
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
  type SimulationEvent,
  tick,
  vec3Meters,
  vec3MetersPerSecond,
} from "@greyboxed/contracts";
import { runAudioViewContract } from "@greyboxed/contracts/testing";
import { describe, expect, it, vi } from "vitest";
import type { AudioContextLike } from "../src/audio/audio-context-like";
import type { SpatialCueName } from "../src/audio/procedural-voices";
import { WebAudioView } from "../src/audio/web-audio-view";
import { FakeAudioContext, FakeGestureTarget } from "./fake-audio-context";

function must<T>(value: T | undefined, label: string): T {
  if (value === undefined) throw new Error(`Expected ${label} to be defined`);
  return value;
}

function playerEntity(x: number, y: number, z: number, yaw = 0, pitch = 0): EntitySnapshot {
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
    state: { kind: "player", grounded: true, lookYaw: radians(yaw), lookPitch: radians(pitch) },
  };
}

function propEntity(id: string, x: number, y: number, z: number): EntitySnapshot {
  return {
    id: entityId(id),
    position: vec3Meters(x, y, z),
    velocity: vec3MetersPerSecond(0, 0, 0),
    rotation: IDENTITY_QUAT,
    visual: { shape: "sphere", radius: meters(0.5), colorHex: 0xf59e0b },
    state: { kind: "prop" },
  };
}

function makeFrame(
  entities: readonly EntitySnapshot[],
  events: readonly SimulationEvent[] = [],
): RenderFrame {
  return { tick: tick(1), alpha: 1, dtSeconds: FIXED_TIMESTEP_SECONDS, entities, events };
}

function allEventFixtures(
  propA: EntitySnapshot,
  propB: EntitySnapshot,
  trig: EntitySnapshot,
): readonly SimulationEvent[] {
  return [
    { tick: tick(1), type: "jumped", entityId: PLAYER_ENTITY_ID },
    { tick: tick(1), type: "landed", entityId: PLAYER_ENTITY_ID, impactSpeed: metersPerSecond(12) },
    { tick: tick(1), type: "collided", entityA: propA.id, entityB: propB.id },
    {
      tick: tick(1),
      type: "trigger_entered",
      triggerId: trig.id,
      triggerKind: "goal",
      entityId: PLAYER_ENTITY_ID,
    },
    {
      tick: tick(1),
      type: "trigger_exited",
      triggerId: trig.id,
      triggerKind: "goal",
      entityId: PLAYER_ENTITY_ID,
    },
    {
      tick: tick(1),
      type: "interacted",
      actorId: PLAYER_ENTITY_ID,
      targetId: propA.id,
      distanceMeters: meters(3),
      hitPoint: vec3Meters(1, 2, -3),
    },
    { tick: tick(1), type: "world_reset" },
  ];
}

runAudioViewContract(
  "WebAudioView (fake context)",
  () => new WebAudioView({ context: new FakeAudioContext() }),
);
runAudioViewContract("WebAudioView (unavailable)", () => new WebAudioView({ context: null }));

describe("WebAudioView", () => {
  it("lazily constructs a single AudioContext only after a user gesture", async () => {
    let created = 0;
    const onCreated = (): void => {
      created += 1;
    };
    class LazyHostCtx extends FakeAudioContext {
      constructor() {
        super("suspended");
        onCreated();
      }
    }
    const target = new FakeGestureTarget();
    const view = new WebAudioView({ host: { AudioContext: LazyHostCtx }, target });

    expect(created).toBe(0);
    expect(view.audioState).toBe("suspended");
    view.applyFrame(
      makeFrame(
        [playerEntity(0, 1.5, 0)],
        [{ tick: tick(1), type: "jumped", entityId: PLAYER_ENTITY_ID }],
      ),
    );
    expect(created).toBe(0);

    target.emit("pointerdown");
    await Promise.resolve();
    expect(created).toBe(1);
    expect(view.audioState).toBe("running");
    expect(target.listenerCount("keydown")).toBe(0);
    await view.unlock();
    expect(created).toBe(1);
    view.dispose();
  });

  it("syncs 3D listener pose, plays cached HRTF buffers, and reports stereo output meter peaks", () => {
    const ctx = new FakeAudioContext("running");
    const view = new WebAudioView({ context: ctx });
    const propA = propEntity("a", 2, 1, -4);
    const propB = propEntity("b", 8, 5, -10);
    const trig = propEntity("goal-1", 6, 1, 2);

    view.applyFrame(
      makeFrame(
        [playerEntity(3, 2, -5, Math.PI / 2, 0.25), propA, propB, trig],
        allEventFixtures(propA, propB, trig),
      ),
    );
    expect(ctx.listener.positionX?.value).toBeCloseTo(3);
    expect(ctx.listener.forwardX?.value).toBeCloseTo(-Math.cos(0.25));
    expect(ctx.listener.upY?.value).toBeCloseTo(Math.cos(0.25));
    expect(ctx.bufferSources).toHaveLength(7);
    expect(ctx.panners).toHaveLength(6);
    expect(ctx.splitters).toHaveLength(1);
    expect(ctx.analysers).toHaveLength(2);

    must(ctx.analysers[0], "left analyser").simulatedPeak = 0.62;
    must(ctx.analysers[1], "right analyser").simulatedPeak = 0.21;
    const level = view.getOutputLevel();
    expect(level.peak).toBeCloseTo(0.62, 5);
    expect(level.leftPeak).toBeCloseTo(0.62, 5);
    expect(level.rightPeak).toBeCloseTo(0.21, 5);

    const buffersBefore = ctx.buffers.length;
    view.applyFrame(
      makeFrame(
        [playerEntity(3, 2, -5)],
        [{ tick: tick(2), type: "jumped", entityId: PLAYER_ENTITY_ID }],
      ),
    );
    expect(ctx.buffers.length).toBe(buffersBefore);
    view.dispose();
  });

  it("awaits unlock before scheduling cues/sweeps and surfaces blocked state on rejection", async () => {
    const ctx = new FakeAudioContext("suspended");
    const view = new WebAudioView({ context: ctx });
    const cues: readonly SpatialCueName[] = [
      "jump",
      "land",
      "collide",
      "trigger",
      "pickup",
      "respawn",
      "beacon",
      "reset",
    ];
    const results = await Promise.all(
      cues.map((cue) =>
        view.playSpatialCue(cue, cue === "reset" ? undefined : vec3Meters(1, 1.5, -2)),
      ),
    );
    expect(results.every(Boolean)).toBe(true);
    expect(ctx.resume).toHaveBeenCalled();
    expect(ctx.bufferSources).toHaveLength(8);
    expect(ctx.panners).toHaveLength(7);

    const sweepCtx = new FakeAudioContext("running");
    const sweepView = new WebAudioView({ context: sweepCtx });
    sweepView.applyFrame(makeFrame([playerEntity(0, 1.5, 0, 0, 0)]));
    expect(await sweepView.playTestSpatialSweep()).toBe(true);
    expect(must(sweepCtx.panners[0], "left").positionX.value).toBeLessThan(-5);
    expect(must(sweepCtx.panners[1], "center").positionX.value).toBeCloseTo(0);
    expect(must(sweepCtx.panners[2], "right").positionX.value).toBeGreaterThan(5);
    sweepView.dispose();

    const blockedCtx = new FakeAudioContext("suspended");
    blockedCtx.resume.mockRejectedValueOnce(new Error("Autoplay blocked"));
    const blockedView = new WebAudioView({ context: blockedCtx });
    expect(await blockedView.playTestSpatialSweep()).toBe(false);
    expect(blockedView.audioState).toBe("blocked");
    expect(blockedCtx.bufferSources).toHaveLength(0);
    blockedView.dispose();
  });

  it("supports legacy AudioListener setPosition/setOrientation and minimal oscillator stubs", async () => {
    const setPosition = vi.fn();
    const setOrientation = vi.fn();
    const base = new FakeAudioContext("running");
    const legacyStub: AudioContextLike = {
      currentTime: base.currentTime,
      state: base.state,
      destination: base.destination,
      listener: { setPosition, setOrientation },
      createOscillator: () => base.createOscillator(),
      createGain: () => base.createGain(),
      createBiquadFilter: () => base.createBiquadFilter(),
      createPanner: () => base.createPanner(),
      resume: () => base.resume(),
      close: () => base.close(),
    };
    const view = new WebAudioView({ context: legacyStub });
    view.applyFrame(makeFrame([playerEntity(2, 1.5, -3)]));
    expect(setPosition).toHaveBeenCalledWith(2, 1.5, -3);
    expect(setOrientation).toHaveBeenCalled();
    expect(await view.playSpatialCue("jump", vec3Meters(0, 1, -2))).toBe(true);
    expect(base.oscillators).toHaveLength(1);
    expect(view.getOutputLevel().peak).toBe(0);
    view.dispose();

    const off = new WebAudioView({ context: null });
    expect(off.audioState).toBe("unavailable");
    expect(await off.unlock()).toBe("unavailable");
  });
});
