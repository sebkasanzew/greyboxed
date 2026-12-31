import {
  createLogger,
  INITIAL_TICK,
  type LevelConfig,
  type LevelConfigInput,
  parseClientEnv,
  type RenderFrame,
  type Replay,
  type SceneDiagnostics,
} from "@greyboxed/contracts";
import { createBrowserAudioContext } from "./audio/audio-context-like";
import { WebAudioView } from "./audio/web-audio-view";
import {
  bindReleaseKeyHandler,
  createLazyDevHost,
  createMultimodalInput,
  findKnownLevelById,
  readDevQueryParams,
  resolveInitialLevel,
} from "./bootstrap-dev";
import { createSimulationBridge } from "./bridge";
import { loadRuntimeLevel } from "./level-loader";
import { createReplayController } from "./replay-controller";
import type { DevWorkbenchUiAdapter, GreyboxedDevController } from "./ui/workbench-port";

declare global {
  interface Window {
    __GREYBOXED_SCENE_DIAGNOSTICS__?: SceneDiagnostics;
    __GREYBOXED_DEV__?: GreyboxedDevController;
  }
}

interface BootstrapGameOptions {
  readonly initialDevOpen?: boolean;
  readonly defaultLevelId?: string;
  readonly devWorkbenchUi?: DevWorkbenchUiAdapter;
}

const DEFAULT_MANIFEST_URL = "/assets/colliders.manifest.json";
const noop = (): void => undefined;

interface GameHandle {
  loadLevel(level: LevelConfigInput): Promise<LevelConfig>;
  exportReplay(): Promise<Replay>;
  dispose(): void;
}

export async function bootstrapGame(
  root: HTMLElement,
  options: BootstrapGameOptions = {},
): Promise<GameHandle> {
  const env = parseClientEnv(import.meta.env);
  const logger = createLogger({ enabled: env.VITE_GAME_DEBUG, namespace: "game", sink: console });
  const win = root.ownerDocument.defaultView ?? window;
  const query = readDevQueryParams(win);

  const canvas = root.ownerDocument.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.dataset["testid"] = "game-canvas";
  const reticle = root.ownerDocument.createElement("div");
  reticle.className = "reticle";
  reticle.setAttribute("aria-hidden", "true");
  root.append(canvas, reticle);

  const loadInitialLevel = async (): Promise<LevelConfig> => {
    const base = resolveInitialLevel(options.defaultLevelId);
    return loadRuntimeLevel(base, { manifestUrl: DEFAULT_MANIFEST_URL, manifestOptional: true });
  };
  const initialLevel = await loadInitialLevel();

  const [bridge, { createThreeView }] = await Promise.all([
    createSimulationBridge(env.VITE_SIM_RUNTIME, {
      seed: env.VITE_DEFAULT_SEED,
      level: initialLevel,
    }),
    import("@greyboxed/render-three"),
  ]);
  const view = await createThreeView({
    canvas,
    level: bridge.level,
    backend: env.VITE_RENDER_BACKEND,
    collectDiagnostics: env.VITE_GAME_DEBUG,
  });
  const input = createMultimodalInput(win, root);
  const audio = new WebAudioView({
    context: createBrowserAudioContext(win),
    target: win,
  });

  let disposed = false;
  let lastTimeMs = performance.now();
  let lastFrame: RenderFrame = bridge.advanceFrame(0, input);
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
    audio.applyFrame(renderFrame);
    renderDiagnostics();
    devHost.onFrame(renderFrame, viewportWidth, viewportHeight);
  };

  const loadLevel = (level: LevelConfigInput): Promise<LevelConfig> => {
    const run = transitionChain.then(async () => {
      if (disposed) throw new Error("Cannot load level after game disposal");
      const nextLevel = await bridge.loadLevel(level);
      if (disposed) return nextLevel;
      view.setLevel(nextLevel);
      replayController.onLevelChanged(nextLevel);
      devHost.onLevelChanged(nextLevel);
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

  let onReplayChanged: () => void = noop;
  let enterPlaytest: () => void = noop;
  const replayController = createReplayController({
    defaultSeed: env.VITE_DEFAULT_SEED,
    getCurrentLevel: () => bridge.level,
    getLastFrame: () => lastFrame,
    loadLevel,
    enterPlaytestMode: () => enterPlaytest(),
    findLevelById: findKnownLevelById,
    onChange: () => onReplayChanged(),
  });

  const devHost = createLazyDevHost({
    root,
    canvas,
    reticle,
    view,
    input,
    runtime: bridge.runtime,
    replay: replayController,
    customAdapter: options.devWorkbenchUi,
    isDisposed: () => disposed,
    getCurrentLevel: () => bridge.level,
    getLastFrame: () => lastFrame,
    getViewportSize: () => [viewportWidth, viewportHeight],
    loadLevel,
  });
  onReplayChanged = devHost.onReplayChanged;
  enterPlaytest = devHost.enterPlaytest;
  win["__GREYBOXED_DEV__"] = devHost.controller;

  const onMuteKey = (event: KeyboardEvent): void => {
    if (event.code === "KeyM" && !event.repeat) {
      audio.setMuted(!audio.muted);
    }
  };
  win.addEventListener("keydown", onMuteKey);

  const syncSize = (): void => {
    viewportWidth = Math.max(root.clientWidth, 1);
    viewportHeight = Math.max(root.clientHeight, 1);
    view.resize(viewportWidth, viewportHeight);
  };
  syncSize();
  view.setViewMode("playtest");
  applyRenderFrame(lastFrame);
  const resizeObserver = new ResizeObserver(syncSize);
  resizeObserver.observe(root);

  const unbindKeys = bindReleaseKeyHandler(
    win,
    () => devHost.controller.toggle(),
    () => devHost.getMode(),
    loadLevel,
  );

  if (options.initialDevOpen === true || query.devRequested) {
    await devHost.controller.open();
  }

  const frame = (nowMs: number): void => {
    if (disposed) return;
    const deltaSeconds = (nowMs - lastTimeMs) / 1000;
    lastTimeMs = nowMs;
    if (devHost.getMode() === "playtest") {
      applyRenderFrame(bridge.advanceFrame(deltaSeconds, replayController.wrapInputSource(input)));
    } else if (lastFrame.tick === INITIAL_TICK) {
      view.applyFrame(lastFrame);
    } else {
      view.updateInspectControls(deltaSeconds);
    }
    rafId = win.requestAnimationFrame(frame);
  };
  rafId = win.requestAnimationFrame(frame);
  logger.info(
    `started: backend=${view.backend} runtime=${bridge.runtime} level=${bridge.level.id}`,
  );

  return {
    loadLevel,
    exportReplay: () => bridge.exportReplay(),
    dispose(): void {
      if (disposed) return;
      disposed = true;
      unbindKeys();
      win.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      devHost.dispose();
      replayController.dispose();
      if (win["__GREYBOXED_DEV__"] === devHost.controller) delete win["__GREYBOXED_DEV__"];
      win.removeEventListener("keydown", onMuteKey);
      input.dispose();
      reticle.remove();
      audio.dispose();
      view.dispose();
      bridge.dispose();
      delete win["__GREYBOXED_SCENE_DIAGNOSTICS__"];
      canvas.remove();
    },
  };
}
