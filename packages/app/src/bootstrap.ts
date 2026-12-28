import {
  createLogger,
  FIXED_TIMESTEP_SECONDS,
  parseClientEnv,
  type SnapshotPair,
  tick,
} from "@greyboxed/contracts";
import { FixedTimestepAccumulator } from "@greyboxed/sim";
import { interpolateSnapshots } from "@greyboxed/view-model";
import { createSimulationBridge } from "./bridge";
import { DebugHud } from "./hud";
import { KeyboardInputSource } from "./keyboard-input";
import { TickRateMeter } from "./tick-rate-meter";

interface GameHandle {
  dispose(): void;
}

export async function bootstrapGame(root: HTMLElement): Promise<GameHandle> {
  const env = parseClientEnv(import.meta.env);
  const logger = createLogger({ enabled: env.VITE_GAME_DEBUG, namespace: "game", sink: console });
  const win = root.ownerDocument.defaultView ?? window;

  const canvas = root.ownerDocument.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.dataset["testid"] = "game-canvas";
  root.append(canvas);

  const bridge = await createSimulationBridge(env.VITE_SIM_RUNTIME, {
    seed: env.VITE_DEFAULT_SEED,
  });
  const { createThreeView } = await import("@greyboxed/render-three");
  const view = await createThreeView({
    canvas,
    level: bridge.level,
    backend: env.VITE_RENDER_BACKEND,
  });
  const input = new KeyboardInputSource(win);
  const hud = new DebugHud(root);
  const accumulator = new FixedTimestepAccumulator(FIXED_TIMESTEP_SECONDS);

  let snapshots: SnapshotPair | undefined;
  const unsubscribe = bridge.onSnapshots((pair) => {
    snapshots = pair;
  });
  let nextTick = snapshots?.current.tick ?? tick(0);

  const syncSize = (): void => {
    view.resize(Math.max(root.clientWidth, 1), Math.max(root.clientHeight, 1));
  };
  syncSize();
  const resizeObserver = new ResizeObserver(syncSize);
  resizeObserver.observe(root);

  logger.info(`started: backend=${view.backend} runtime=${bridge.runtime}`);

  let lastTimeMs = performance.now();
  const meter = new TickRateMeter(lastTimeMs);
  let rafId = 0;
  let disposed = false;

  const frame = (nowMs: number): void => {
    if (disposed) {
      return;
    }
    const { ticks, alpha } = accumulator.accumulate((nowMs - lastTimeMs) / 1000);
    lastTimeMs = nowMs;

    for (let i = 0; i < ticks; i += 1) {
      bridge.submitInput(input.sampleFrame(nextTick));
      nextTick = tick(nextTick + 1);
    }
    meter.record(ticks, nowMs);

    if (snapshots !== undefined) {
      const renderFrame = interpolateSnapshots(snapshots, alpha);
      view.applyFrame(renderFrame);
      hud.update({
        backend: view.backend,
        runtime: bridge.runtime,
        ticksPerSecond: meter.ticksPerSecond,
        frame: renderFrame,
      });
    }
    rafId = win.requestAnimationFrame(frame);
  };
  rafId = win.requestAnimationFrame(frame);

  return {
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      win.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      unsubscribe();
      input.dispose();
      hud.dispose();
      view.dispose();
      bridge.dispose();
      canvas.remove();
    },
  };
}
