import {
  DEFAULT_SEED,
  FIXED_TIMESTEP_SECONDS,
  type RenderFrame,
  selectPrimaryPlayer,
} from "@greyboxed/contracts";
import type { CameraArmTelemetry } from "@greyboxed/render-three";
import { createSimulationBridge } from "./bridge";
import { KeyboardInputSource } from "./keyboard-input";
import { CameraRaycastHud, type InteractionLogEntry } from "./playground-camera-raycast-hud";
import { CAMERA_RAYCAST_LEVELS } from "./playground-camera-raycast-levels";
import { createAppUiAgent } from "./ui/agent-bridge";
import { readEventDetail, registerUiSdkElements } from "./ui/scene-entity-primitive";

interface CameraRaycastDebugState {
  readonly levelId: string;
  readonly tick: number;
  readonly grounded: boolean;
  readonly arm: CameraArmTelemetry;
  readonly yawRad: number;
  readonly pitchRad: number;
  readonly hitCount: number;
  readonly lastHit: InteractionLogEntry | null;
}

declare global {
  interface Window {
    __CAMERA_RAYCAST_PLAYGROUND_STATE__?: CameraRaycastDebugState;
  }
}

function readPlayerPose(frame: RenderFrame): {
  readonly yawRad: number;
  readonly pitchRad: number;
  readonly grounded: boolean;
} {
  const player = selectPrimaryPlayer(frame.entities);
  if (player === undefined) {
    return { yawRad: 0, pitchRad: 0, grounded: false };
  }
  return {
    yawRad: player.state.lookYaw,
    pitchRad: player.state.lookPitch,
    grounded: player.state.grounded,
  };
}

async function boot(): Promise<void> {
  const uiAgent = createAppUiAgent();
  const canvas = document.querySelector<HTMLCanvasElement>("#pg-canvas");
  if (canvas === null) {
    throw new Error("Missing playground canvas element");
  }
  const initialOption = CAMERA_RAYCAST_LEVELS[0];
  if (initialOption === undefined) {
    throw new Error("CAMERA_RAYCAST_LEVELS must not be empty");
  }

  const [bridge, { createThreeView }] = await Promise.all([
    createSimulationBridge("local", { seed: DEFAULT_SEED, level: initialOption.level }),
    import("@greyboxed/render-three"),
    registerUiSdkElements(),
  ]);
  const view = await createThreeView({ canvas, level: bridge.level, backend: "auto" });
  const input = new KeyboardInputSource(window);
  const hud = new CameraRaycastHud(bridge.level.id);

  let currentLevelId = bridge.level.id;
  let lastFrame: RenderFrame = bridge.advanceFrame(0, input);
  let transitionChain: Promise<void> = Promise.resolve();
  let disposed = false;

  const publishTelemetry = (): void => {
    const arm = view.getCameraArmTelemetry();
    const { yawRad, pitchRad, grounded } = readPlayerPose(lastFrame);
    hud.updateTelemetry(currentLevelId, arm, yawRad, pitchRad);
    window["__CAMERA_RAYCAST_PLAYGROUND_STATE__"] = {
      levelId: currentLevelId,
      tick: lastFrame.tick,
      grounded,
      arm,
      yawRad,
      pitchRad,
      hitCount: hud.hitCount,
      lastHit: hud.lastHit,
    };
  };

  const switchLevel = (levelId: string): void => {
    const option = CAMERA_RAYCAST_LEVELS.find((entry) => entry.id === levelId);
    if (option === undefined) {
      return;
    }
    transitionChain = transitionChain.then(async () => {
      if (disposed) {
        return;
      }
      const next = await bridge.loadLevel(option.level);
      if (disposed) {
        return;
      }
      currentLevelId = next.id;
      hud.clearLog();
      view.setLevel(next);
      lastFrame = bridge.advanceFrame(0, input);
      view.applyFrame(lastFrame);
      publishTelemetry();
    });
  };

  hud.levelControl.addEventListener("valuechange", (event) => {
    const detail = readEventDetail(event);
    if (typeof detail.value === "string" && detail.value !== currentLevelId) {
      switchLevel(detail.value);
    }
  });
  hud.fireBtn.addEventListener("action", () => {
    input.triggerInteract();
    lastFrame = bridge.advanceFrame(FIXED_TIMESTEP_SECONDS, input);
    hud.recordEvents(lastFrame.events);
    view.applyFrame(lastFrame);
    publishTelemetry();
  });
  hud.resetBtn.addEventListener("action", () => {
    input.triggerReset();
  });

  const syncSize = (): void => {
    view.resize(Math.max(canvas.clientWidth, 1), Math.max(canvas.clientHeight, 1));
  };
  syncSize();
  const resizeObserver = new ResizeObserver(syncSize);
  resizeObserver.observe(canvas);

  view.applyFrame(lastFrame);
  publishTelemetry();

  let lastTimeMs = performance.now();
  let rafId = 0;
  const loop = (nowMs: number): void => {
    if (disposed) {
      return;
    }
    const dt = (nowMs - lastTimeMs) / 1000;
    lastTimeMs = nowMs;
    lastFrame = bridge.advanceFrame(dt, input);
    hud.recordEvents(lastFrame.events);
    view.applyFrame(lastFrame);
    publishTelemetry();
    rafId = window.requestAnimationFrame(loop);
  };
  rafId = window.requestAnimationFrame(loop);

  window.addEventListener("pagehide", () => {
    if (disposed) {
      return;
    }
    disposed = true;
    window.cancelAnimationFrame(rafId);
    resizeObserver.disconnect();
    input.dispose();
    view.dispose();
    bridge.dispose();
    uiAgent.dispose();
  });
}

void boot();
