import {
  DEFAULT_LEVEL_CONFIG,
  DEFAULT_SEED,
  DEFAULT_TICK_RATE,
  FIXED_TIMESTEP_SECONDS,
  type LevelConfig,
  type Replay,
  ReplaySchema,
  type SimulationSnapshot,
  selectPrimaryPlayer,
  tick,
  type Vec3Meters,
} from "@greyboxed/contracts";
import type { ReplayGhostViewHandle } from "@greyboxed/render-three";
import { RAPIER_PHYSICS_RUNTIME, ReplayRecorder, SimulationWorld } from "@greyboxed/sim";
import { KeyboardInputSource } from "../src/keyboard-input";
import { BUILTIN_LEVELS } from "../src/playground-editor-state";
import { downloadJsonText, PENDING_REPLAY_STORAGE_KEY } from "../src/replay-helpers";
import type { EntityDelta, ReplayTimelineSession } from "../src/replay-session";

interface ReplaySpikeState {
  readonly tick: number;
  readonly maxTick: number;
  readonly firstDivergentTick: number | null;
  readonly hashA: string;
  readonly hashB: string;
  readonly status: "MATCH" | "DIVERGED" | "SOLO";
  readonly metrics: {
    readonly fullBuildMs: number;
    readonly perTickStepMs: number;
    readonly snapshotJsonBytesPerTick: number;
    readonly keyframeSeekMs: number;
  };
}

declare global {
  interface Window {
    __REPLAY_SPIKE_STATE__?: ReplaySpikeState;
  }
}

export function resolveStatus(
  hasCandidate: boolean,
  hashA: string,
  hashB: string,
): ReplaySpikeState["status"] {
  if (!hasCandidate) {
    return "SOLO";
  }
  return hashA === hashB ? "MATCH" : "DIVERGED";
}

export function publishSpikeState(state: ReplaySpikeState): void {
  const stateKey = "__REPLAY_SPIKE_STATE__";
  window[stateKey] = state;
}

export function formatEventsText(
  targetTick: number,
  events: readonly { readonly type: string }[],
): string {
  if (events.length === 0) {
    return "Events: none";
  }
  return `Events @${String(targetTick)}: ${events.map((e) => e.type).join(", ")}`;
}

export function bindImport(
  input: HTMLInputElement,
  onLoaded: (s: ReplayTimelineSession) => void,
  onError: (err: unknown) => void,
  loadSession: (replay: Replay) => Promise<ReplayTimelineSession>,
): void {
  input.addEventListener("change", () => {
    void readReplayFile(input)
      .then(async (replay) => {
        if (replay !== undefined) {
          onLoaded(await loadSession(replay));
        }
      })
      .catch(onError);
  });
}

export function syncCanvasSize(canvas: HTMLCanvasElement, view: ReplayGhostViewHandle): void {
  const parent = canvas.parentElement;
  const width = parent ? Math.max(parent.clientWidth, 1) : 800;
  const height = parent ? Math.max(parent.clientHeight, 1) : 400;
  view.resize(width, height);
}

export function toSoloDeltas(snapshot: SimulationSnapshot): EntityDelta[] {
  return snapshot.entities.map((e) => ({
    id: e.id,
    posA: e.position,
    posB: null,
    velA: e.velocity,
    velB: null,
    dx: null,
    dy: null,
    dz: null,
    deltaMeters: null,
    deltaSpeed: null,
  }));
}

export function extractPlayerPath(snapshots: readonly SimulationSnapshot[]): Vec3Meters[] {
  const path: Vec3Meters[] = [];
  for (const snapshot of snapshots) {
    const player = selectPrimaryPlayer(snapshot.entities);
    if (player !== undefined) {
      path.push(player.position);
    }
  }
  return path;
}

export function resolveLevelForReplay(replay: Replay): LevelConfig {
  return (
    BUILTIN_LEVELS.find((entry) => entry.id === replay.header.levelId)?.level ??
    DEFAULT_LEVEL_CONFIG
  );
}

export function consumePendingReplay(): Replay | undefined {
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(PENDING_REPLAY_STORAGE_KEY);
    if (raw !== null) window.sessionStorage.removeItem(PENDING_REPLAY_STORAGE_KEY);
  } catch {
    return undefined;
  }
  if (raw === null) return undefined;
  const parsed: unknown = JSON.parse(raw);
  return ReplaySchema.parse(parsed);
}

export function downloadReplayJson(replay: Replay, filename: string): void {
  downloadJsonText(JSON.stringify(replay, null, 2), filename);
}

async function readReplayFile(input: HTMLInputElement): Promise<Replay | undefined> {
  const file = input.files?.[0];
  input.value = "";
  if (file === undefined) {
    return undefined;
  }
  return ReplaySchema.parse(JSON.parse(await file.text()));
}

interface LiveRecorderController {
  readonly active: boolean;
  start(onFrame: (snapshot: SimulationSnapshot, liveTick: number) => void): Promise<void>;
  finish(): Replay | undefined;
}

function advanceLiveSteps(
  world: SimulationWorld,
  input: KeyboardInputSource,
  recorder: ReplayRecorder,
  startTick: number,
  accumulatedSeconds: number,
): { nextTick: number; remainder: number } {
  let currentTick = startTick;
  let acc = accumulatedSeconds;
  while (acc >= FIXED_TIMESTEP_SECONDS) {
    const frame = input.sampleFrame(tick(currentTick));
    recorder.record(frame);
    world.step(frame);
    currentTick += 1;
    acc -= FIXED_TIMESTEP_SECONDS;
  }
  return { nextTick: currentTick, remainder: acc };
}

export function createLiveRecorderController(): LiveRecorderController {
  let world: SimulationWorld | undefined;
  let recorder: ReplayRecorder | undefined;
  let input: KeyboardInputSource | undefined;
  let rafId = 0;
  let currentTick = 0;

  return {
    get active(): boolean {
      return world !== undefined;
    },
    async start(onFrame): Promise<void> {
      world = await SimulationWorld.create({ seed: DEFAULT_SEED });
      recorder = new ReplayRecorder({
        seed: DEFAULT_SEED,
        levelId: world.level.id,
        tickRate: DEFAULT_TICK_RATE,
        physicsRuntime: RAPIER_PHYSICS_RUNTIME,
      });
      input = new KeyboardInputSource(window);
      currentTick = 0;
      let lastMs = performance.now();
      let acc = 0;
      const loop = (nowMs: number): void => {
        if (!world || !input || !recorder) {
          return;
        }
        const delta = Math.min(0.1, (nowMs - lastMs) / 1000);
        lastMs = nowMs;
        const stepped = advanceLiveSteps(world, input, recorder, currentTick, acc + delta);
        currentTick = stepped.nextTick;
        acc = stepped.remainder;
        onFrame(world.getSnapshot(), currentTick);
        rafId = window.requestAnimationFrame(loop);
      };
      rafId = window.requestAnimationFrame(loop);
    },
    finish(): Replay | undefined {
      window.cancelAnimationFrame(rafId);
      input?.dispose();
      world?.dispose();
      input = undefined;
      world = undefined;
      const built = recorder?.build();
      recorder = undefined;
      return built;
    },
  };
}
