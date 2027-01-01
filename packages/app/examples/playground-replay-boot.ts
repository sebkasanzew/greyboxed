import { DEFAULT_LEVEL_CONFIG, type LevelConfig, type Replay } from "@greyboxed/contracts";
import { type ReplayComparison, ReplayTimelineSession } from "../src/replay-session";
import { consumePendingReplay, resolveLevelForReplay } from "./playground-replay-io";

export function loadReplaySession(replay: Replay): Promise<ReplayTimelineSession> {
  return ReplayTimelineSession.create(replay, resolveLevelForReplay(replay));
}

export function computeReplayMaxTick(
  comparison: ReplayComparison | undefined,
  sessionA: ReplayTimelineSession | undefined,
): number {
  return comparison ? comparison.maxTick : (sessionA?.maxTick ?? 0);
}

export function readPendingReplaySafe(): {
  readonly replay: Replay | undefined;
  readonly initialLevel: LevelConfig;
  readonly error: unknown;
} {
  try {
    const replay = consumePendingReplay();
    return {
      replay,
      initialLevel: replay ? resolveLevelForReplay(replay) : DEFAULT_LEVEL_CONFIG,
      error: undefined,
    };
  } catch (error: unknown) {
    return { replay: undefined, initialLevel: DEFAULT_LEVEL_CONFIG, error };
  }
}

export async function bootInitialReplaySessions(
  pending: ReturnType<typeof readPendingReplaySafe>,
  applySessions: (a: ReplayTimelineSession, b?: ReplayTimelineSession) => Promise<void>,
  loadDemo: () => Promise<void>,
  showError: (err: unknown) => void,
): Promise<void> {
  if (pending.replay !== undefined) {
    try {
      await applySessions(await loadReplaySession(pending.replay));
    } catch (err: unknown) {
      await loadDemo();
      showError(err);
    }
    return;
  }
  await loadDemo();
  if (pending.error !== undefined) showError(pending.error);
}
