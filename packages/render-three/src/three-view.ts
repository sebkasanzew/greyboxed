import type {
  LevelConfig,
  RenderBackendPreference,
  RenderFrame,
  RenderViewPort,
  SceneDiagnostics,
} from "@greyboxed/contracts";
import { createRenderer, type GameRenderer } from "./renderer";
import { ThreeSceneView } from "./scene-view";

export interface ThreeViewOptions {
  readonly canvas: HTMLCanvasElement;
  readonly level: LevelConfig;
  readonly backend: RenderBackendPreference;
  readonly collectDiagnostics?: boolean;
}

class ThreeRenderView implements RenderViewPort {
  private readonly renderer: GameRenderer;
  private readonly sceneView: ThreeSceneView;

  constructor(renderer: GameRenderer, sceneView: ThreeSceneView) {
    this.renderer = renderer;
    this.sceneView = sceneView;
  }

  get backend(): string {
    return this.renderer.backend;
  }

  setLevel(level: LevelConfig): void {
    this.sceneView.setLevel(level);
  }

  applyFrame(frame: RenderFrame): void {
    this.sceneView.applyFrame(frame);
    this.renderer.render(this.sceneView.scene, this.sceneView.camera);
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height);
    this.sceneView.resize(width, height);
  }

  inspectScene(): SceneDiagnostics {
    return this.sceneView.inspectScene(this.renderer.getRenderTelemetry());
  }

  dispose(): void {
    this.sceneView.dispose();
    this.renderer.dispose();
  }
}

export async function createThreeView(options: ThreeViewOptions): Promise<RenderViewPort> {
  const renderer = await createRenderer(
    options.canvas,
    options.backend,
    options.collectDiagnostics ?? false,
  );
  return new ThreeRenderView(renderer, new ThreeSceneView(options.level));
}
