import {
  createLogger,
  INITIAL_TICK,
  type LevelConfig,
  type LevelConfigInput,
  parseClientEnv,
  type Replay,
  type SceneDiagnostics,
} from "@greyboxed/contracts";
import { createSimulationBridge } from "./bridge";
import { DebugHud } from "./hud";
import { KeyboardInputSource } from "./keyboard-input";
import { LEVEL_CATALOG } from "./level-catalog";
import { loadRuntimeLevel } from "./level-loader";
import { TickRateMeter } from "./tick-rate-meter";

declare global {
  interface Window {
    __GREYBOXED_SCENE_DIAGNOSTICS__?: SceneDiagnostics;
  }
}

const DEFAULT_MANIFEST_URL = "/assets/colliders.manifest.json";
const LEVEL_KEY_MAP: Readonly<Record<string, number>> = {
  Digit1: 0,
  Digit2: 1,
  Digit3: 2,
};

interface GameHandle {
  loadLevel(level: LevelConfigInput): Promise<LevelConfig>;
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

  const initialLevel = await loadRuntimeLevel(LEVEL_CATALOG[0], {
    manifestUrl: DEFAULT_MANIFEST_URL,
    manifestOptional: true,
  });
  const bridge = await createSimulationBridge(env.VITE_SIM_RUNTIME, {
    seed: env.VITE_DEFAULT_SEED,
    level: initialLevel,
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

  logger.info(
    `started: backend=${view.backend} runtime=${bridge.runtime} level=${bridge.level.id}`,
  );

  let lastTimeMs = performance.now();
  let lastTick = INITIAL_TICK;
  const meter = new TickRateMeter(lastTimeMs);
  let rafId = 0;
  let disposed = false;
  let transitionChain: Promise<void> = Promise.resolve();

  const loadLevel = (level: LevelConfigInput): Promise<LevelConfig> => {
    const run = transitionChain.then(async () => {
      if (disposed) {
        throw new Error("Cannot load level after game disposal");
      }
      const nextLevel = await bridge.loadLevel(level);
      if (disposed) {
        return nextLevel;
      }
      view.setLevel(nextLevel);
      hud.resetLastEvent();
      lastTick = INITIAL_TICK;
      logger.info(`switched level: ${nextLevel.id}`);
      return nextLevel;
    });
    transitionChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat) {
      return;
    }
    const catalogIndex = LEVEL_KEY_MAP[event.code];
    const targetLevel = catalogIndex === undefined ? undefined : LEVEL_CATALOG[catalogIndex];
    if (targetLevel === undefined) {
      return;
    }
    loadLevel(targetLevel).catch((error: unknown) => {
      logger.error(
        `failed to switch level: ${error instanceof Error ? error.message : String(error)}`,
      );
    });
  };
  win.addEventListener("keydown", onKeyDown);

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
      levelId: bridge.level.id,
      ticksPerSecond: meter.ticksPerSecond,
      frame: renderFrame,
    });
    rafId = win.requestAnimationFrame(frame);
  };
  rafId = win.requestAnimationFrame(frame);

  return {
    loadLevel,
    exportReplay(): Promise<Replay> {
      return bridge.exportReplay();
    },
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      win.removeEventListener("keydown", onKeyDown);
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
