import {
  DEFAULT_LEVEL_CONFIG,
  DEFAULT_SEED,
  DEFAULT_TICK_RATE,
  type InputSource,
  type LevelConfig,
  LevelConfigSchema,
  type RenderFrame,
  ReplaySchema,
  seconds,
  tick,
} from "@greyboxed/contracts";
import { createInputFrame, EMPTY_INTENT, RAPIER_PHYSICS_RUNTIME } from "@greyboxed/sim";
import { describe, expect, it } from "vitest";
import { createReplayController } from "../src/replay-controller";
import { classifyDroppedJson, formatReplayStatusText } from "../src/replay-helpers";

function makeIdleFrame(targetTick = 0): RenderFrame {
  return {
    tick: tick(targetTick),
    alpha: 1,
    dtSeconds: seconds(1 / DEFAULT_TICK_RATE),
    entities: [],
    events: [],
  };
}

describe("replay controller & helpers", () => {
  it("classifies replay JSON vs level JSON cleanly", () => {
    const sampleReplay = JSON.stringify({
      header: {
        seed: DEFAULT_SEED,
        levelId: DEFAULT_LEVEL_CONFIG.id,
        tickRate: DEFAULT_TICK_RATE,
        physicsRuntime: RAPIER_PHYSICS_RUNTIME,
      },
      frames: [],
    });
    expect(classifyDroppedJson("run.replay.json", "{}")).toBe("replay");
    expect(classifyDroppedJson("greyboxed-replay-a.json", sampleReplay)).toBe("replay");
    expect(classifyDroppedJson("courtyard.level.json", '{"id":"courtyard"}')).toBe("level");
    expect(classifyDroppedJson("broken.json", "{oops")).toBe("level");
  });

  it("formats status readouts for idle, recording, recorded, and playing states", () => {
    const base = {
      tickCount: 12,
      playTick: 4,
      hash: "abcdef019999",
      seed: DEFAULT_SEED,
      levelId: "courtyard",
      replayJson: null,
      error: null,
    };
    expect(formatReplayStatusText({ ...base, status: "idle" })).toBe("Idle");
    expect(formatReplayStatusText({ ...base, status: "recording" })).toBe("Recording · 12 ticks");
    expect(formatReplayStatusText({ ...base, status: "recorded" })).toBe(
      "Recorded · 12 ticks · #abcdef01",
    );
    expect(formatReplayStatusText({ ...base, status: "playing" })).toBe("Playing · 4/12");
  });

  it("records, stops, validates invalid replays, reloads, and plays back deterministically", async () => {
    let activeLevel: LevelConfig = DEFAULT_LEVEL_CONFIG;
    let enteredPlaytest = 0;
    const controller = createReplayController({
      defaultSeed: DEFAULT_SEED,
      getCurrentLevel: () => activeLevel,
      getLastFrame: () => makeIdleFrame(3),
      loadLevel: async (next) => {
        activeLevel = LevelConfigSchema.parse({ ...DEFAULT_LEVEL_CONFIG, ...next });
        return activeLevel;
      },
      enterPlaytestMode: () => {
        enteredPlaytest += 1;
      },
      findLevelById: (id) => (id === DEFAULT_LEVEL_CONFIG.id ? DEFAULT_LEVEL_CONFIG : undefined),
      onChange: () => undefined,
    });

    await controller.startRecording();
    expect(enteredPlaytest).toBe(1);
    expect(controller.getReplayState().status).toBe("recording");

    const fakeInput: InputSource = {
      sampleFrame: (t) => createInputFrame(t, { ...EMPTY_INTENT, moveZ: -1 }),
      dispose: () => undefined,
    };
    const recInput = controller.wrapInputSource(fakeInput);
    recInput.sampleFrame(tick(0));
    recInput.sampleFrame(tick(1));
    recInput.sampleFrame(tick(2));
    expect(controller.getReplayState().tickCount).toBe(3);

    const recorded = controller.stopRecording();
    expect(recorded).not.toBeNull();
    expect(ReplaySchema.safeParse(recorded).success).toBe(true);
    expect(controller.getReplayState().status).toBe("recorded");
    expect(controller.getReplayState().hash).toMatch(/^[0-9a-f]{8}$/);

    const bad = await controller.loadReplay({ nope: true });
    expect(bad.ok).toBe(false);
    expect(controller.getReplayState().error).toMatch(/Invalid replay/);

    const loaded = await controller.loadReplay(recorded);
    expect(loaded.ok).toBe(true);

    await controller.playLoadedReplay();
    expect(enteredPlaytest).toBe(2);
    expect(controller.getReplayState().status).toBe("playing");
    const playInput = controller.wrapInputSource(fakeInput);
    expect(playInput.sampleFrame(tick(0)).intent.moveZ).toBe(-1);
    expect(playInput.sampleFrame(tick(1)).intent.moveZ).toBe(-1);
    expect(playInput.sampleFrame(tick(2)).intent.moveZ).toBe(-1);
    expect(controller.getReplayState().playTick).toBe(3);
    playInput.sampleFrame(tick(3));
    expect(controller.getReplayState().status).toBe("recorded");

    controller.dispose();
  });
});
