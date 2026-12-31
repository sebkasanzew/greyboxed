import {
  createLogger,
  FIXED_TIMESTEP_SECONDS,
  INITIAL_TICK,
  type LevelConfig,
  type LevelConfigInput,
  parseClientEnv,
  type RenderFrame,
  type Replay,
  type SceneDiagnostics,
} from "@greyboxed/contracts";
import { createSimulationBridge } from "./bridge";
import { DebugHud } from "./hud";
import { KeyboardInputSource } from "./keyboard-input";
import { LEVEL_CATALOG } from "./level-catalog";
import { loadRuntimeLevel } from "./level-loader";
import { TickRateMeter } from "./tick-rate-meter";
import { createAppUiAgent } from "./ui/agent-bridge";
import { deriveInteractiveEntities, SceneEntityOverlay } from "./ui/scene-entity-overlay";
import { registerUiSdkElements } from "./ui/scene-entity-primitive";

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
  // Create the @ui-sdk agent BEFORE mounting any UI or 3D semantic elements.
  const uiAgent = createAppUiAgent();

  const canvas = root.ownerDocument.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.dataset["testid"] = "game-canvas";
  const overlayEl = root.ownerDocument.createElement("div");
  overlayEl.className = "scene-entity-overlay";
  overlayEl.setAttribute("aria-label", "3D entity controls");
  root.append(canvas, overlayEl);

  const initialLevel = await loadRuntimeLevel(LEVEL_CATALOG[0], {
    manifestUrl: DEFAULT_MANIFEST_URL,
    manifestOptional: true,
  });
  const [bridge, { createThreeView }] = await Promise.all([
    createSimulationBridge(env.VITE_SIM_RUNTIME, {
      seed: env.VITE_DEFAULT_SEED,
      level: initialLevel,
    }),
    import("@greyboxed/render-three"),
    registerUiSdkElements(),
  ]);
  const view = await createThreeView({
    canvas,
    level: bridge.level,
    backend: env.VITE_RENDER_BACKEND,
    collectDiagnostics: env.VITE_GAME_DEBUG,
  });
  const input = new KeyboardInputSource(win);
  const overlay = new SceneEntityOverlay(overlayEl, view, {
    canvas,
    entities: deriveInteractiveEntities(bridge.level),
  });
  const reticle = root.ownerDocument.createElement("div");
  reticle.className = "reticle";
  reticle.setAttribute("aria-hidden", "true");
  root.append(reticle);

  let paused = false;
  let disposed = false;
  let lastTimeMs = performance.now();
  let lastTick = INITIAL_TICK;
  let lastFrame: RenderFrame = bridge.advanceFrame(0, input);
  const meter = new TickRateMeter(lastTimeMs);
  let rafId = 0;
  let transitionChain: Promise<void> = Promise.resolve();
  let viewportWidth = Math.max(root.clientWidth, 1);
  let viewportHeight = Math.max(root.clientHeight, 1);

  const renderDiagnostics = (): void => {
    if (env.VITE_GAME_DEBUG) {
      win["__GREYBOXED_SCENE_DIAGNOSTICS__"] = view.inspectScene();
    }
  };

  const applyRenderFrame = (renderFrame: RenderFrame): void => {
    lastFrame = renderFrame;
    view.applyFrame(renderFrame);
    renderDiagnostics();
    overlay.updatePositions(viewportWidth, viewportHeight);
    hud.update({
      backend: view.backend,
      runtime: bridge.runtime,
      levelId: bridge.level.id,
      ticksPerSecond: meter.ticksPerSecond,
      frame: renderFrame,
    });
  };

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
      hud.setLevelId(nextLevel.id);
      overlay.setEntities(deriveInteractiveEntities(nextLevel));
      lastTick = INITIAL_TICK;
      applyRenderFrame(bridge.advanceFrame(0, input));
      logger.info(`switched level: ${nextLevel.id}`);
      return nextLevel;
    });
    transitionChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };

  const switchLevelSafe = (target: LevelConfig | undefined): void => {
    if (target === undefined) {
      return;
    }
    loadLevel(target).catch((error: unknown) => {
      logger.error(
        `failed to switch level: ${error instanceof Error ? error.message : String(error)}`,
      );
    });
  };

  const hud = new DebugHud(root, {
    levels: LEVEL_CATALOG,
    initialLevelId: bridge.level.id,
    onLevelSelect(levelId): void {
      switchLevelSafe(LEVEL_CATALOG.find((entry) => entry.id === levelId));
    },
    onPausedChange(nextPaused): void {
      paused = nextPaused;
    },
    onReset(): void {
      input.triggerReset();
      if (paused) {
        const resetFrame = bridge.advanceFrame(FIXED_TIMESTEP_SECONDS, input);
        lastTick = resetFrame.tick;
        applyRenderFrame(resetFrame);
      }
    },
  });

  const syncSize = (): void => {
    viewportWidth = Math.max(root.clientWidth, 1);
    viewportHeight = Math.max(root.clientHeight, 1);
    view.resize(viewportWidth, viewportHeight);
    overlay.updatePositions(viewportWidth, viewportHeight);
  };
  syncSize();
  applyRenderFrame(lastFrame);
  const resizeObserver = new ResizeObserver(syncSize);
  resizeObserver.observe(root);

  logger.info(
    `started: backend=${view.backend} runtime=${bridge.runtime} level=${bridge.level.id}`,
  );

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat) {
      return;
    }
    const catalogIndex = LEVEL_KEY_MAP[event.code];
    const targetLevel = catalogIndex === undefined ? undefined : LEVEL_CATALOG[catalogIndex];
    switchLevelSafe(targetLevel);
  };
  win.addEventListener("keydown", onKeyDown);

  const frame = (nowMs: number): void => {
    if (disposed) {
      return;
    }
    const deltaSeconds = (nowMs - lastTimeMs) / 1000;
    lastTimeMs = nowMs;

    if (!paused) {
      const renderFrame = bridge.advanceFrame(deltaSeconds, input);
      const elapsedTicks = Math.max(0, renderFrame.tick - lastTick);
      lastTick = renderFrame.tick;
      meter.record(elapsedTicks, nowMs);
      applyRenderFrame(renderFrame);
    } else {
      overlay.updatePositions(viewportWidth, viewportHeight);
    }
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
      overlay.dispose();
      hud.dispose();
      reticle.remove();
      view.dispose();
      bridge.dispose();
      uiAgent.dispose();
      delete win["__GREYBOXED_SCENE_DIAGNOSTICS__"];
      overlayEl.remove();
      canvas.remove();
    },
  };
}
