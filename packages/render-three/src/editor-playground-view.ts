import type { LevelConfig, RenderBackendPreference, RenderFrame } from "@greyboxed/contracts";
import {
  type EditorCameraPreset,
  type EditorDebugOverlays,
  type EditorMode,
  EditorPlaygroundScene,
} from "./editor-playground-scene";
import { createRenderer } from "./renderer";

export {
  type EditorCameraPreset,
  type EditorDebugOverlays,
  type EditorMode,
  EditorPlaygroundScene,
} from "./editor-playground-scene";

export interface EditorPlaygroundViewOptions {
  readonly canvas: HTMLCanvasElement;
  readonly level: LevelConfig;
  readonly backend: RenderBackendPreference;
}

export interface EditorPlaygroundView {
  readonly backend: string;
  setLevel(level: LevelConfig): void;
  setMode(mode: EditorMode): void;
  setDebugOverlays(overlays: Partial<EditorDebugOverlays>): void;
  setSelectedId(id: string | null): void;
  setCameraPreset(preset: EditorCameraPreset): void;
  orbit(deltaYaw: number, deltaPitch: number): void;
  zoom(deltaDistance: number): void;
  resetCamera(): void;
  pickObjectAtNdc(ndcX: number, ndcY: number): string | null;
  applyPlaytestFrame(frame: RenderFrame): void;
  render(): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

export async function createEditorPlaygroundView(
  options: EditorPlaygroundViewOptions,
): Promise<EditorPlaygroundView> {
  const renderer = await createRenderer(options.canvas, options.backend);
  const sceneView = new EditorPlaygroundScene(options.level);
  return {
    get backend(): string {
      return renderer.backend;
    },
    setLevel: (level) => {
      sceneView.setLevel(level);
    },
    setMode: (mode) => {
      sceneView.setMode(mode);
    },
    setDebugOverlays: (overlays) => {
      sceneView.setDebugOverlays(overlays);
    },
    setSelectedId: (id) => {
      sceneView.setSelectedId(id);
    },
    setCameraPreset: (preset) => {
      sceneView.setCameraPreset(preset);
    },
    orbit: (deltaYaw, deltaPitch) => {
      sceneView.orbit(deltaYaw, deltaPitch);
    },
    zoom: (deltaDistance) => {
      sceneView.zoom(deltaDistance);
    },
    resetCamera: () => {
      sceneView.resetCamera();
    },
    pickObjectAtNdc: (ndcX, ndcY) => sceneView.pickObjectAtNdc(ndcX, ndcY),
    applyPlaytestFrame: (frame) => {
      sceneView.applyPlaytestFrame(frame);
    },
    render: () => {
      renderer.render(sceneView.scene, sceneView.camera);
    },
    resize: (width, height) => {
      renderer.setSize(width, height);
      sceneView.resize(width, height);
    },
    dispose: () => {
      sceneView.dispose();
      renderer.dispose();
    },
  };
}
