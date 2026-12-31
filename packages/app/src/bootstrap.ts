import {
  createLogger,
  INITIAL_TICK,
  parseClientEnv,
  type Replay,
  type SceneDiagnostics,
} from "@greyboxed/contracts";
import { createSimulationBridge } from "./bridge";
import { DebugHud } from "./hud";
import { KeyboardInputSource } from "./keyboard-input";
import { TickRateMeter } from "./tick-rate-meter";

declare global {
  interface Window {
    __GREYBOXED_SCENE_DIAGNOSTICS__?: SceneDiagnostics;
  }
}

interface GameHandle {
  exportReplay(): Promise<Replay>;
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
    collectDiagnostics: env.VITE_GAME_DEBUG,
  });
  const input = new KeyboardInputSource(win);
  const hud = new DebugHud(root);

  const syncSize = (): void => {
    view.resize(Math.max(root.clientWidth, 1), Math.max(root.clientHeight, 1));
  };
  syncSize();
  const resizeObserver = new ResizeObserver(syncSize);
  resizeObserver.observe(root);

  logger.info(`started: backend=${view.backend} runtime=${bridge.runtime}`);

  let lastTimeMs = performance.now();
  let lastTick = INITIAL_TICK;
  const meter = new TickRateMeter(lastTimeMs);
  let rafId = 0;
  let disposed = false;

  const frame = (nowMs: number): void => {
    if (disposed) {
      return;
    }
    const deltaSeconds = (nowMs - lastTimeMs) / 1000;
    lastTimeMs = nowMs;

    const renderFrame = bridge.advanceFrame(deltaSeconds, input);
    const elapsedTicks = Math.max(0, renderFrame.tick - lastTick);
    lastTick = renderFrame.tick;
    meter.record(elapsedTicks, nowMs);

    view.applyFrame(renderFrame);
    if (env.VITE_GAME_DEBUG) {
      win["__GREYBOXED_SCENE_DIAGNOSTICS__"] = view.inspectScene();
    }
    hud.update({
      backend: view.backend,
      runtime: bridge.runtime,
      ticksPerSecond: meter.ticksPerSecond,
      frame: renderFrame,
    });
    rafId = win.requestAnimationFrame(frame);
  };
  rafId = win.requestAnimationFrame(frame);

  return {
    exportReplay(): Promise<Replay> {
      return bridge.exportReplay();
    },
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      win.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      input.dispose();
      hud.dispose();
      view.dispose();
      bridge.dispose();
      delete win["__GREYBOXED_SCENE_DIAGNOSTICS__"];
      canvas.remove();
    },
  };
}
