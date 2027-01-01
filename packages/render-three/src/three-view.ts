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

export function createBoundViewLifecycle(renderer: GameRenderer, sceneView: ThreeSceneView) {
  return {
    resize(width: number, height: number): void {
      renderer.setSize(width, height);
      sceneView.resize(width, height);
    },
    render(): void {
      renderer.render(sceneView.scene, sceneView.camera);
    },
    dispose(): void {
      sceneView.dispose();
      renderer.dispose();
    },
  };
}

class ThreeRenderView implements RenderViewPort {
  private readonly renderer: GameRenderer;
  private readonly sceneView: ThreeSceneView;
  private readonly lifecycle: ReturnType<typeof createBoundViewLifecycle>;

  constructor(renderer: GameRenderer, sceneView: ThreeSceneView) {
    this.renderer = renderer;
    this.sceneView = sceneView;
    this.lifecycle = createBoundViewLifecycle(renderer, sceneView);
  }

  get backend(): string {
    return this.renderer.backend;
  }

  setLevel(level: LevelConfig): void {
    this.sceneView.setLevel(level);
  }

  applyFrame(frame: RenderFrame): void {
    this.sceneView.applyFrame(frame);
    this.lifecycle.render();
  }

  resize(width: number, height: number): void {
    this.lifecycle.resize(width, height);
  }

  inspectScene(): SceneDiagnostics {
    return this.sceneView.inspectScene(this.renderer.getRenderTelemetry());
  }

  dispose(): void {
    this.lifecycle.dispose();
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
