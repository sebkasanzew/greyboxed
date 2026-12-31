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
import { describe, expect, it } from "vitest";
import { WebAudioView } from "../src/audio/web-audio-view";
import { FakeAudioContext, FakeGestureTarget } from "./fake-audio-context";

function must<T>(value: T | undefined, label: string): T {
  if (value === undefined) {
    throw new Error(`Expected ${label} to be defined`);
  }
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

function runLanding(speed: number) {
  const ctx = new FakeAudioContext("running");
  const view = new WebAudioView({ context: ctx });
  const event: SimulationEvent = {
    tick: tick(1),
    type: "landed",
    entityId: PLAYER_ENTITY_ID,
    impactSpeed: metersPerSecond(speed),
  };
  view.applyFrame(makeFrame([playerEntity(1, 0.6, 2)], [event]));
  const voiceGain = must(ctx.gains[1], "landing gain");
  const filter = must(ctx.filters[0], "landing filter");
  const osc = must(ctx.oscillators[0], "landing oscillator");
  const peak = must(
    voiceGain.gain.events.find((item) => item.kind === "linear"),
    "peak gain ramp",
  );
  return { peakGain: peak.value, cutoff: filter.frequency.value, filter, osc };
}

runAudioViewContract("WebAudioView (fake context)", () => {
  return new WebAudioView({ context: new FakeAudioContext() });
});

runAudioViewContract("WebAudioView (unavailable)", () => {
  return new WebAudioView({ context: null });
});

describe("WebAudioView", () => {
  it("syncs 3D AudioListener position, forward, and up orientation from primary player", () => {
    const ctx = new FakeAudioContext("running");
    const view = new WebAudioView({ context: ctx });

    expect(view.backend).toBe("webaudio");
    view.applyFrame(makeFrame([playerEntity(3, 2, -5, Math.PI / 2, 0.25)]));

    expect(ctx.listener.positionX.value).toBeCloseTo(3);
    expect(ctx.listener.positionY.value).toBeCloseTo(2);
    expect(ctx.listener.positionZ.value).toBeCloseTo(-5);
    expect(ctx.listener.forwardX.value).toBeCloseTo(-Math.cos(0.25));
    expect(ctx.listener.forwardY.value).toBeCloseTo(Math.sin(0.25));
    expect(ctx.listener.forwardZ.value).toBeCloseTo(0);
    expect(ctx.listener.upX.value).toBeCloseTo(Math.sin(0.25));
    expect(ctx.listener.upY.value).toBeCloseTo(Math.cos(0.25));
    expect(ctx.listener.upZ.value).toBeCloseTo(0);
    view.dispose();
  });

  it("synthesizes positioned jumped voice (220 -> 440 Hz over 0.11s) at entity", () => {
    const ctx = new FakeAudioContext("running");
    const view = new WebAudioView({ context: ctx });
    view.applyFrame(
      makeFrame(
        [playerEntity(4, 1.5, -2)],
        [{ tick: tick(1), type: "jumped", entityId: PLAYER_ENTITY_ID }],
      ),
    );

    const panner = must(ctx.panners[0], "jump panner");
    expect(panner.distanceModel).toBe("inverse");
    expect(panner.refDistance).toBe(2);
    expect(panner.maxDistance).toBe(60);
    expect([panner.positionX.value, panner.positionY.value, panner.positionZ.value]).toEqual([
      4, 1.5, -2,
    ]);

    const freqs = must(ctx.oscillators[0], "jump oscillator").frequency.events;
    expect(freqs[0]).toMatchObject({ kind: "set", value: 220, time: 1.0 });
    expect(must(freqs[1], "jump end freq").value).toBeCloseTo(440);
    expect(must(freqs[1], "jump end freq").time - 1.0).toBeCloseTo(0.11, 5);
  });

  it("scales landed low-passed thud gain and cutoff by clamped impactSpeed / 12", () => {
    const soft = runLanding(0.5);
    const mid = runLanding(6);
    const hard = runLanding(24);

    expect(soft.filter.type).toBe("lowpass");
    expect(soft.osc.frequency.events[0]?.value).toBeCloseTo(140);
    expect(soft.osc.frequency.events[1]?.value).toBeCloseTo(48);
    expect(mid.peakGain).toBeGreaterThan(soft.peakGain);
    expect(hard.peakGain).toBeGreaterThan(mid.peakGain);
    expect(mid.cutoff).toBeGreaterThan(soft.cutoff);
    expect(hard.cutoff).toBeGreaterThan(mid.cutoff);
    expect(hard.peakGain / soft.peakGain).toBeCloseTo(1.0 / 0.15, 2);
  });

  it("positions collided dual-oscillator clack (320 + 510 Hz, 0.09s) at midpoint", () => {
    const ctx = new FakeAudioContext("running");
    const view = new WebAudioView({ context: ctx });
    const propA = propEntity("a", 2, 1, -4);
    const propB = propEntity("b", 8, 5, -10);
    view.applyFrame(
      makeFrame(
        [playerEntity(0, 1, 0), propA, propB],
        [{ tick: tick(1), type: "collided", entityA: propA.id, entityB: propB.id }],
      ),
    );

    const panner = must(ctx.panners[0], "collision panner");
    expect([panner.positionX.value, panner.positionY.value, panner.positionZ.value]).toEqual([
      5, 3, -7,
    ]);
    expect(ctx.oscillators).toHaveLength(2);
    expect(must(ctx.oscillators[0], "low osc").frequency.events[0]?.value).toBe(320);
    expect(must(ctx.oscillators[1], "high osc").frequency.events[0]?.value).toBe(510);
    const endRamp = must(must(ctx.gains[1], "collide gain").gain.events.at(-1), "end ramp");
    expect(endRamp.time - 1.0).toBeCloseTo(0.09, 5);
  });

  it("plays non-positional two-note chime (523.25 -> 659.25 Hz) on world_reset", () => {
    const ctx = new FakeAudioContext("running");
    const view = new WebAudioView({ context: ctx });
    view.applyFrame(makeFrame([playerEntity(0, 1, 0)], [{ tick: tick(1), type: "world_reset" }]));

    expect(ctx.panners).toHaveLength(0);
    const osc1 = must(ctx.oscillators[0], "first chime osc");
    const osc2 = must(ctx.oscillators[1], "second chime osc");
    expect(osc1.frequency.events[0]?.value).toBeCloseTo(523.25);
    expect(osc2.frequency.events[0]?.value).toBeCloseTo(659.25);
    expect(must(osc2.startedAt, "note 2 start")).toBeGreaterThan(must(osc1.startedAt, "note 1"));
  });

  it("gates master gain and skips voice synthesis when muted", () => {
    const ctx = new FakeAudioContext("running");
    const view = new WebAudioView({ context: ctx });
    const masterGain = must(ctx.gains[0], "master gain");

    expect(masterGain.gain.value).toBe(1);
    view.setMuted(true);
    expect(view.muted).toBe(true);
    expect(masterGain.gain.value).toBe(0);

    view.applyFrame(
      makeFrame(
        [playerEntity(2, 1, -3)],
        [{ tick: tick(1), type: "jumped", entityId: PLAYER_ENTITY_ID }],
      ),
    );
    expect(ctx.listener.positionX.value).toBeCloseTo(2);
    expect(ctx.oscillators).toHaveLength(0);
    view.setMuted(false);
    expect(masterGain.gain.value).toBe(1);
  });

  it("resumes suspended context on first user gesture and cleans up listeners on dispose", async () => {
    const ctx = new FakeAudioContext("suspended");
    const target = new FakeGestureTarget();
    const view = new WebAudioView({ context: ctx, target });

    expect(target.listenerCount("keydown")).toBe(1);
    expect(target.listenerCount("pointerdown")).toBe(1);
    target.emit("keydown");
    await Promise.resolve();

    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(target.listenerCount("keydown")).toBe(0);
    expect(target.listenerCount("pointerdown")).toBe(0);
    view.dispose();
    view.dispose();
    expect(ctx.close).toHaveBeenCalledTimes(1);
  });

  it("degrades gracefully when AudioContext is unavailable", () => {
    const view = new WebAudioView({ context: null });
    expect(view.backend).toBe("unavailable");
    view.setMuted(true);
    expect(view.muted).toBe(true);
    expect(() =>
      view.applyFrame(makeFrame([playerEntity(0, 1, 0)], [{ tick: tick(1), type: "world_reset" }])),
    ).not.toThrow();
    view.dispose();
    expect(() => view.applyFrame(makeFrame([]))).toThrow();
  });
});
