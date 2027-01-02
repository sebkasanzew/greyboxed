import {
  createLogger,
  INITIAL_TICK,
  type LevelConfig,
  type LevelConfigInput,
  type RenderFrame,
  type Replay,
  type SceneDiagnostics,
} from "@greyboxed/contracts";
import { WebAudioView } from "./audio/web-audio-view";
import { createDevAudioBridge } from "./bootstrap-audio";
import { type BootstrapConfigInput, resolveBootstrapConfig } from "./bootstrap-config";
import {
  bindReleaseKeyHandler,
  createGameCanvasElements,
  createLazyDevHost,
  createMultimodalInput,
  findKnownLevelById,
  readDevQueryParams,
  resolveInitialLevel,
} from "./bootstrap-dev";
import { createSimulationBridge } from "./bridge";
import type { GreyboxedDevController, WorkbenchLoader } from "./dev-host-types";
import { loadRuntimeLevel } from "./level-loader";
import { createReplayController } from "./replay-controller";

declare global {
  interface Window {
    __GREYBOXED_SCENE_DIAGNOSTICS__?: SceneDiagnostics;
    __GREYBOXED_DEV__?: GreyboxedDevController;
  }
}

export interface BootstrapGreyboxedAppOptions extends BootstrapConfigInput {
  readonly defaultLevelId?: string;
  readonly initialDevOpen?: boolean;
  readonly loadWorkbench?: WorkbenchLoader;
}

export interface GreyboxedAppHandle {
  loadLevel(level: LevelConfigInput): Promise<LevelConfig>;
  exportReplay(): Promise<Replay>;
  dispose(): void;
}

const noop = (): void => undefined;

/** Bootstraps a playable greyboxed app (canvas, input, audio, simulation bridge, and optional workbench). */
export async function bootstrapGreyboxedApp(
  root: HTMLElement,
  options: BootstrapGreyboxedAppOptions = {},
): Promise<GreyboxedAppHandle> {
  const cfg = resolveBootstrapConfig(options);
  const logger = createLogger({ enabled: cfg.debug, namespace: "game", sink: console });
  const win = root.ownerDocument.defaultView ?? window;
  const query = readDevQueryParams(win);

  const { canvas, reticle } = createGameCanvasElements(root.ownerDocument);
  root.append(canvas, reticle);

  const initialLevel = await loadRuntimeLevel(
    resolveInitialLevel(cfg.levels, options.defaultLevelId),
    {
      manifestUrl: cfg.manifestUrl,
      manifestOptional: true,
    },
  );

  const [bridge, { createThreeView }] = await Promise.all([
    createSimulationBridge(cfg.runtime, { seed: cfg.seed, level: initialLevel }),
    import("@greyboxed/render-three"),
  ]);
  const view = await createThreeView({
    canvas,
    level: bridge.level,
    backend: cfg.backend,
    collectDiagnostics: cfg.debug,
  });
  const input = createMultimodalInput(win, root);
  let notifyDevAudio: (() => void) | undefined;
  const audio = new WebAudioView({
    host: win,
    target: win,
    onStateChange: () => notifyDevAudio?.(),
  });

  let disposed = false;
  let lastTimeMs = performance.now();
  let lastFrame: RenderFrame = bridge.advanceFrame(0, input);
  let rafId = 0;
  let transitionChain: Promise<void> = Promise.resolve();
  let viewportWidth = Math.max(root.clientWidth, 1);
  let viewportHeight = Math.max(root.clientHeight, 1);

  const applyRenderFrame = (renderFrame: RenderFrame): void => {
    lastFrame = renderFrame;
    view.applyFrame(renderFrame);
    audio.applyFrame(renderFrame);
    if (cfg.debug) win["__GREYBOXED_SCENE_DIAGNOSTICS__"] = view.inspectScene();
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
    defaultSeed: cfg.seed,
    getCurrentLevel: () => bridge.level,
    getLastFrame: () => lastFrame,
    loadLevel,
    enterPlaytestMode: () => enterPlaytest(),
    findLevelById: (id) => findKnownLevelById(cfg.levels, id),
    onChange: () => onReplayChanged(),
  });

  const devHost = createLazyDevHost({
    root,
    canvas,
    reticle,
    view,
    input,
    runtime: bridge.runtime,
    levels: cfg.levelEntries,
    replay: replayController,
    audio: createDevAudioBridge(audio, () => notifyDevAudio?.()),
    loadWorkbench: options.loadWorkbench,
    isDisposed: () => disposed,
    getCurrentLevel: () => bridge.level,
    getLastFrame: () => lastFrame,
    getViewportSize: () => [viewportWidth, viewportHeight],
    loadLevel,
  });
  onReplayChanged = devHost.onReplayChanged;
  enterPlaytest = devHost.enterPlaytest;
  notifyDevAudio = devHost.onAudioChanged;
  win["__GREYBOXED_DEV__"] = devHost.controller;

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

  const unbindKeys = bindReleaseKeyHandler(win, {
    levels: cfg.levels,
    toggleDev: () => devHost.controller.toggle(),
    getMode: () => devHost.getMode(),
    loadLevel,
    toggleMute: () => audio.setMuted(!audio.muted),
  });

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
      devHost.onAudioChanged();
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
