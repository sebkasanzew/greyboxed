import type { Replay, Seed } from "@greyboxed/contracts";

export const PENDING_REPLAY_STORAGE_KEY = "greyboxed:pending-replay-a";

export type ReplayControllerStatus = "idle" | "recording" | "recorded" | "playing";

export interface ReplayControllerState {
  readonly status: ReplayControllerStatus;
  readonly tickCount: number;
  readonly playTick: number;
  readonly hash: string | null;
  readonly seed: Seed;
  readonly levelId: string;
  readonly replayJson: string | null;
  readonly error: string | null;
}

export type LoadReplayResult =
  { readonly ok: true; readonly replay: Replay } | { readonly ok: false; readonly error: string };

export interface ReplayControllerPort {
  startRecording(): Promise<void>;
  stopRecording(): Replay | null;
  loadReplay(replay: unknown): Promise<LoadReplayResult>;
  playLoadedReplay(): Promise<void>;
  stopReplayPlayback(): void;
  getReplayState(): ReplayControllerState;
}

/** Classifies a dropped JSON file as either `"replay"` or `"level"` by filename or shape. */
export function classifyDroppedJson(filename: string, rawText: string): "replay" | "level" {
  if (filename.toLowerCase().endsWith(".replay.json")) return "replay";
  try {
    const parsed: unknown = JSON.parse(rawText);
    if (typeof parsed === "object" && parsed !== null && "header" in parsed && "frames" in parsed) {
      return "replay";
    }
  } catch {
    // Fall through to level parser so invalid JSON reports cleanly.
  }
  return "level";
}

/** Formats a {@link ReplayControllerState} into a compact human-readable status label. */
export function formatReplayStatusText(state: ReplayControllerState): string {
  if (state.status === "recording") return `Recording · ${String(state.tickCount)} ticks`;
  if (state.status === "playing") {
    return `Playing · ${String(state.playTick)}/${String(state.tickCount)}`;
  }
  if (state.status === "recorded") {
    const hashSuffix = state.hash === null ? "" : ` · #${state.hash.slice(0, 8)}`;
    return `Recorded · ${String(state.tickCount)} ticks${hashSuffix}`;
  }
  return "Idle";
}

/** Formats up to three schema validation issues into a concise single-line message. */
export function formatReplaySchemaError(err: {
  readonly issues: readonly {
    readonly path: readonly PropertyKey[];
    readonly message: string;
  }[];
}): string {
  return err.issues
    .slice(0, 3)
    .map((issue) => `${issue.path.map(String).join(".") || "root"}: ${issue.message}`)
    .join("; ");
}

/** Triggers a browser download of `jsonText` as `filename`. */
export function downloadJsonText(jsonText: string, filename: string): void {
  const blob = new Blob([jsonText], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function createReplayInputWrapper<TFrame, TTick>(
  sample: (targetTick: TTick) => TFrame,
): { sampleFrame(targetTick: TTick): TFrame; dispose(): void } {
  return {
    sampleFrame: sample,
    dispose: () => undefined,
  };
}

export interface ReplayMutableState {
  status: ReplayControllerStatus;
  recordedCount: number;
  playTick: number;
  storedReplay: Replay | null;
  replayJson: string | null;
  hash: string | null;
  levelId: string;
  seed: Seed;
  error: string | null;
}

export function snapshotReplayState(s: ReplayMutableState): ReplayControllerState {
  return {
    status: s.status,
    tickCount: s.recordedCount,
    playTick: s.playTick,
    hash: s.hash,
    seed: s.seed,
    levelId: s.levelId,
    replayJson: s.replayJson,
    error: s.error,
  };
}

export function applyStoredReplay(
  s: ReplayMutableState,
  replay: Replay,
  syncHash: string | null,
): void {
  s.storedReplay = replay;
  s.replayJson = JSON.stringify(replay, null, 2);
  s.recordedCount = replay.frames.length;
  s.playTick = 0;
  s.levelId = replay.header.levelId;
  s.seed = replay.header.seed;
  s.hash = syncHash;
  s.error = null;
  s.status = "recorded";
}

export function validatePlaybackReady(replay: Replay, defaultSeed: Seed): string | null {
  if (replay.frames.length === 0) return "Loaded replay has 0 recorded ticks.";
  if (replay.header.seed !== defaultSeed) {
    return `Replay seed ${String(replay.header.seed)} differs from active seed ${String(defaultSeed)}.`;
  }
  return null;
}
