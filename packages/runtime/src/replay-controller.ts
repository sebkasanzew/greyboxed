import {
  DEFAULT_TICK_RATE,
  type InputSource,
  type LevelConfig,
  type LevelConfigInput,
  type RenderFrame,
  type Replay,
  ReplaySchema,
  type Seed,
  type Tick,
} from "@greyboxed/contracts";
import type * as SimNamespace from "@greyboxed/sim";
import {
  applyStoredReplay,
  createReplayInputWrapper,
  formatReplaySchemaError,
  type LoadReplayResult,
  type ReplayControllerPort,
  type ReplayMutableState,
  snapshotReplayState,
  validatePlaybackReady,
} from "./replay-helpers";

export interface ReplayControllerHandle extends ReplayControllerPort {
  wrapInputSource(baseInput: InputSource): InputSource;
  onLevelChanged(level: LevelConfig): void;
  dispose(): void;
}

export interface ReplayControllerDeps {
  readonly defaultSeed: Seed;
  readonly getCurrentLevel: () => LevelConfig;
  readonly getLastFrame: () => RenderFrame;
  readonly loadLevel: (level: LevelConfigInput) => Promise<LevelConfig>;
  readonly enterPlaytestMode: () => void;
  readonly findLevelById: (levelId: string) => LevelConfig | undefined;
  readonly onChange: () => void;
}

type SimModule = typeof SimNamespace;

/** Creates a lazy-loaded replay recorder and playback controller wired to the host app. */
export function createReplayController(deps: ReplayControllerDeps): ReplayControllerHandle {
  let simPromise: Promise<SimModule> | null = null;
  let simMod: SimModule | null = null;
  let recorder: SimNamespace.ReplayRecorder | null = null;
  let internalTransition = false;
  let hashToken = 0;
  let disposed = false;
  const s: ReplayMutableState = {
    status: "idle",
    recordedCount: 0,
    playTick: 0,
    storedReplay: null,
    replayJson: null,
    hash: null,
    levelId: deps.getCurrentLevel().id,
    seed: deps.defaultSeed,
    error: null,
  };

  const ensureSim = async (): Promise<SimModule> => {
    if (simMod !== null) return simMod;
    simPromise ??= import("@greyboxed/sim").then((mod) => {
      simMod = mod;
      return mod;
    });
    return simPromise;
  };
  const notify = (): void => {
    if (!disposed) deps.onChange();
  };
  const fail = (message: string): LoadReplayResult => {
    s.error = message;
    notify();
    return { ok: false, error: message };
  };
  const verifyHashAsync = (replay: Replay, targetLevel: LevelConfig): void => {
    const token = (hashToken += 1);
    void ensureSim()
      .then((sim) => sim.runReplay(replay, targetLevel))
      .then((snap) => {
        if (disposed || token !== hashToken || simMod === null) return;
        s.hash = simMod.hashSnapshot(snap);
        notify();
      })
      .catch(() => undefined);
  };
  const runInternalLoad = async (level: LevelConfig): Promise<LevelConfig> => {
    internalTransition = true;
    try {
      return await deps.loadLevel(level);
    } finally {
      internalTransition = false;
    }
  };
  const resolveLevelOrFail = (id: string): LevelConfig | null => {
    const match = deps.findLevelById(id);
    if (match === undefined) fail(`Unknown level "${id}" for replay.`);
    return match ?? null;
  };

  const startRecording = async (): Promise<void> => {
    if (disposed) return;
    const sim = await ensureSim();
    const loaded = await runInternalLoad(deps.getCurrentLevel());
    if (disposed) return;
    hashToken += 1;
    recorder = new sim.ReplayRecorder({
      seed: deps.defaultSeed,
      levelId: loaded.id,
      tickRate: DEFAULT_TICK_RATE,
      physicsRuntime: sim.RAPIER_PHYSICS_RUNTIME,
    });
    Object.assign(s, {
      status: "recording",
      recordedCount: 0,
      playTick: 0,
      storedReplay: null,
      replayJson: null,
      hash: null,
      levelId: loaded.id,
      seed: deps.defaultSeed,
      error: null,
    });
    deps.enterPlaytestMode();
    notify();
  };

  const stopRecording = (): Replay | null => {
    if (s.status !== "recording" || recorder === null) return null;
    const built = recorder.build();
    recorder = null;
    const last = deps.getLastFrame();
    const syncHash =
      simMod?.hashSnapshot({ tick: last.tick, seed: built.header.seed, entities: last.entities }) ??
      null;
    applyStoredReplay(s, built, syncHash);
    verifyHashAsync(built, deps.getCurrentLevel());
    notify();
    return built;
  };

  const loadReplay = async (rawReplay: unknown): Promise<LoadReplayResult> => {
    const parsed = ReplaySchema.safeParse(rawReplay);
    if (!parsed.success) return fail(`Invalid replay: ${formatReplaySchemaError(parsed.error)}`);
    const replay = parsed.data;
    const targetLevel = resolveLevelOrFail(replay.header.levelId);
    if (targetLevel === null) return { ok: false, error: s.error ?? "Unknown level" };
    await ensureSim();
    recorder = null;
    s.status = "idle";
    if (deps.getCurrentLevel().id !== targetLevel.id) {
      await runInternalLoad(targetLevel);
      if (disposed) return { ok: false, error: "Disposed" };
    }
    applyStoredReplay(s, replay, null);
    verifyHashAsync(replay, targetLevel);
    notify();
    return { ok: true, replay };
  };

  const playLoadedReplay = async (): Promise<void> => {
    if (disposed || s.storedReplay === null) return;
    const problem = validatePlaybackReady(s.storedReplay, deps.defaultSeed);
    if (problem !== null) {
      fail(problem);
      return;
    }
    const targetLevel = resolveLevelOrFail(s.storedReplay.header.levelId);
    if (targetLevel === null) return;
    await ensureSim();
    await runInternalLoad(targetLevel);
    if (disposed || s.storedReplay === null) return;
    Object.assign(s, { error: null, playTick: 0, status: "playing" });
    deps.enterPlaytestMode();
    notify();
  };

  const stopReplayPlayback = (): void => {
    if (s.status !== "playing") return;
    Object.assign(s, { status: s.storedReplay !== null ? "recorded" : "idle", playTick: 0 });
    notify();
  };

  const wrapInputSource = (baseInput: InputSource): InputSource => {
    if (s.status === "recording" && recorder !== null) {
      const active = recorder;
      return createReplayInputWrapper((targetTick: Tick) => {
        const frame = baseInput.sampleFrame(targetTick);
        active.record(frame);
        s.recordedCount += 1;
        return frame;
      });
    }
    if (s.status === "playing" && s.storedReplay !== null && simMod !== null) {
      const [replay, sim] = [s.storedReplay, simMod];
      return createReplayInputWrapper((targetTick: Tick) => {
        const frame = replay.frames[targetTick];
        if (frame === undefined) {
          Object.assign(s, { status: "recorded", playTick: replay.frames.length });
          notify();
          return sim.createInputFrame(targetTick, sim.EMPTY_INTENT);
        }
        s.playTick = targetTick + 1;
        return sim.createInputFrame(targetTick, frame.intent);
      });
    }
    return baseInput;
  };

  return {
    startRecording,
    stopRecording,
    loadReplay,
    playLoadedReplay,
    stopReplayPlayback,
    getReplayState: () => snapshotReplayState(s),
    wrapInputSource,
    onLevelChanged(nextLevel: LevelConfig): void {
      if (internalTransition) return;
      s.levelId = nextLevel.id;
      if (s.status === "recording" || s.status === "playing") {
        recorder = null;
        Object.assign(s, { status: s.storedReplay !== null ? "recorded" : "idle", playTick: 0 });
        notify();
      }
    },
    dispose(): void {
      disposed = true;
      recorder = null;
    },
  };
}
