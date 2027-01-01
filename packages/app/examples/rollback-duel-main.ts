import { FIXED_TIMESTEP_SECONDS, MAX_FRAME_DELTA_SECONDS, tick } from "@greyboxed/contracts";
import { KeyboardInputSource } from "../src/keyboard-input";
import { RollbackSession } from "../src/rollback-session";
import { ensureUiSelectRegistered } from "../src/ui/select-control";
import {
  createBoundsTracker,
  extractBotPositions,
  type RollbackVerificationResult,
  recordPlayerBounds,
  runRollbackVerification,
  sampleDuelBots,
} from "./rollback-duel-bots";
import { bindRollbackDuelControls } from "./rollback-duel-ui";

interface LiveDuelState {
  readonly tick: number;
  readonly desyncCount: number;
  readonly maxAbsCoordMeters: number;
  readonly minYMeters: number;
  readonly stayedInBounds: boolean;
}

declare global {
  interface Window {
    __ROLLBACK_DUEL_RESULTS__?: RollbackVerificationResult;
    __ROLLBACK_DUEL_STATE__?: LiveDuelState;
  }
}

async function bootstrapRollbackDuel(): Promise<void> {
  await ensureUiSelectRegistered();
  const controls = bindRollbackDuelControls();
  const { createNetcodePlaygroundView } = await import("@greyboxed/render-three");
  const view = await createNetcodePlaygroundView(controls.canvas);
  view.setGhostVisible(controls.readGhostVisible());

  const keyboard = new KeyboardInputSource(window);
  let session = await RollbackSession.create(controls.readConfig());
  let bounds = createBoundsTracker();
  let rebuilding = false;
  let accumulator = 0;
  let lastTimestamp = performance.now();
  let frameTick = 0;
  let lastDidRollback = false;
  let disposed = false;

  const publishLiveState = (): void => {
    const metrics = session.getMetrics();
    window["__ROLLBACK_DUEL_STATE__"] = {
      tick: metrics.tick,
      desyncCount: metrics.desyncCount,
      maxAbsCoordMeters: bounds.maxAbsCoordMeters,
      minYMeters: Number.isFinite(bounds.minYMeters) ? bounds.minYMeters : 0,
      stayedInBounds: bounds.stayedInBounds,
    };
    controls.updateTelemetry(metrics, bounds.maxAbsCoordMeters);
  };

  const rebuildSession = async (): Promise<void> => {
    if (rebuilding || disposed) {
      return;
    }
    rebuilding = true;
    try {
      const next = await RollbackSession.create(controls.readConfig());
      session.dispose();
      session = next;
      bounds = createBoundsTracker();
      frameTick = 0;
      accumulator = 0;
      lastDidRollback = false;
      publishLiveState();
    } finally {
      rebuilding = false;
    }
  };

  controls.onConfigChange(() => void rebuildSession());
  controls.onReset(() => void rebuildSession());
  controls.onGhostToggle((visible) => view.setGhostVisible(visible));
  controls.onRunVerify(() => {
    controls.setVerifyRunning(true);
    controls.setVerifyStatus("Running GGPO rollback check across 5 RTT/delay presets (600t)...");
    void runRollbackVerification(600)
      .then((results) => {
        window["__ROLLBACK_DUEL_RESULTS__"] = results;
        controls.renderVerifyTable(results);
        controls.setVerifyStatus(
          `Verified ${results.length} rollback presets (600 ticks each) with zero desyncs.`,
        );
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        controls.setVerifyStatus(`Verification failed: ${message}`);
      })
      .finally(() => {
        controls.setVerifyRunning(false);
      });
  });

  const handleResize = (): void => {
    view.resize(controls.canvas.clientWidth, controls.canvas.clientHeight);
  };
  window.addEventListener("resize", handleResize);

  const stepFixedTicks = (count: number): boolean => {
    let rolledBack = false;
    for (let i = 0; i < count; i += 1) {
      const positions = extractBotPositions(session.getSnapshot());
      const botInputs = sampleDuelBots(frameTick, positions);
      const peerA =
        controls.readInputMode() === "manual"
          ? keyboard.sampleFrame(tick(frameTick)).intent
          : botInputs.peerA;
      rolledBack = session.advanceFrame(peerA, botInputs.peerB).didRollback || rolledBack;
      recordPlayerBounds(bounds, session.getSnapshot());
      frameTick += 1;
    }
    return rolledBack;
  };

  const loop = (timestamp: number): void => {
    if (disposed) {
      return;
    }
    const rawDt = Math.max(0, (timestamp - lastTimestamp) / 1000);
    lastTimestamp = timestamp;
    const clampedDt = Math.min(rawDt, MAX_FRAME_DELTA_SECONDS);
    accumulator += clampedDt;

    if (!rebuilding) {
      const steps = Math.floor(accumulator / FIXED_TIMESTEP_SECONDS);
      accumulator -= steps * FIXED_TIMESTEP_SECONDS;
      lastDidRollback = stepFixedTicks(steps) || lastDidRollback;
      view.renderSnapshots(
        session.getSnapshot(),
        session.getOracleSnapshot(),
        clampedDt,
        lastDidRollback,
      );
      lastDidRollback = false;
      publishLiveState();
    }

    requestAnimationFrame(loop);
  };

  window.addEventListener("beforeunload", () => {
    disposed = true;
    window.removeEventListener("resize", handleResize);
    keyboard.dispose();
    session.dispose();
    view.dispose();
  });

  controls.setVerifyRunning(false);
  requestAnimationFrame(loop);
}

void bootstrapRollbackDuel();
