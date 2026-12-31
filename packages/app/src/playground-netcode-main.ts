import { FIXED_TIMESTEP_SECONDS, MAX_FRAME_DELTA_SECONDS, tick } from "@greyboxed/contracts";
import { KeyboardInputSource } from "./keyboard-input";
import { bindPlaygroundControls } from "./playground-netcode-ui";
import { sampleDuelBots } from "./rollback-duel-bots";
import { type LatencyMatrixResult, runLatencyMatrix } from "./rollback-matrix";
import { RollbackSession } from "./rollback-session";

declare global {
  interface Window {
    __NETCODE_SPIKE_RESULTS__?: LatencyMatrixResult;
  }
}

async function bootstrapNetcodePlayground(): Promise<void> {
  const controls = bindPlaygroundControls();
  const { createNetcodePlaygroundView } = await import("@greyboxed/render-three");
  const view = await createNetcodePlaygroundView(controls.canvas);
  view.setGhostVisible(controls.readGhostVisible());

  const keyboard = new KeyboardInputSource(window);
  let session = await RollbackSession.create(controls.readConfig());
  let rebuilding = false;
  let accumulator = 0;
  let lastTimestamp = performance.now();
  let frameTick = 0;
  let lastDidRollback = false;
  let disposed = false;

  const rebuildSession = async (): Promise<void> => {
    if (rebuilding || disposed) {
      return;
    }
    rebuilding = true;
    try {
      const next = await RollbackSession.create(controls.readConfig());
      session.dispose();
      session = next;
      frameTick = 0;
      accumulator = 0;
      lastDidRollback = false;
      controls.updateTelemetry(session.getMetrics());
    } finally {
      rebuilding = false;
    }
  };

  controls.onConfigChange(() => {
    void rebuildSession();
  });
  controls.onReset(() => {
    void rebuildSession();
  });
  controls.onGhostToggle((visible) => {
    view.setGhostVisible(visible);
  });
  controls.onRunMatrix(() => {
    controls.setMatrixRunning(true);
    controls.setMatrixStatus("Running automated 9-scenario latency matrix (300 ticks/case)...");
    void runLatencyMatrix(300)
      .then((results) => {
        window["__NETCODE_SPIKE_RESULTS__"] = results;
        controls.renderMatrixTable(results);
        controls.setMatrixStatus(
          `Completed ${results.length} scenarios (300 ticks each). Results published to window["__NETCODE_SPIKE_RESULTS__"].`,
        );
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        controls.setMatrixStatus(`Matrix failed: ${message}`);
      })
      .finally(() => {
        controls.setMatrixRunning(false);
      });
  });

  const handleResize = (): void => {
    view.resize(controls.canvas.clientWidth, controls.canvas.clientHeight);
  };
  window.addEventListener("resize", handleResize);

  const stepFixedTicks = (count: number): boolean => {
    let rolledBack = false;
    for (let i = 0; i < count; i += 1) {
      const botInputs = sampleDuelBots(frameTick);
      const peerA =
        controls.readInputMode() === "manual"
          ? keyboard.sampleFrame(tick(frameTick)).intent
          : botInputs.peerA;
      rolledBack = session.advanceFrame(peerA, botInputs.peerB).didRollback || rolledBack;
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
      controls.updateTelemetry(session.getMetrics());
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

  controls.setMatrixRunning(false);
  requestAnimationFrame(loop);
}

void bootstrapNetcodePlayground();
