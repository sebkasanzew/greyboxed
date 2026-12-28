import type { LevelConfig, RenderFrame, RenderViewPort } from "../src";

export class NullRenderView implements RenderViewPort {
  readonly backend = "null";
  readonly level: LevelConfig;
  private latestFrame: RenderFrame | undefined;
  private appliedCount = 0;
  private size = { width: 0, height: 0 };
  private isDisposed = false;

  constructor(level: LevelConfig) {
    this.level = level;
  }

  get lastFrame(): RenderFrame | undefined {
    return this.latestFrame;
  }

  get frameCount(): number {
    return this.appliedCount;
  }

  get viewport(): { readonly width: number; readonly height: number } {
    return this.size;
  }

  get disposed(): boolean {
    return this.isDisposed;
  }

  applyFrame(frame: RenderFrame): void {
    if (this.isDisposed) {
      throw new Error("Cannot apply frame to disposed RenderViewPort");
    }
    this.latestFrame = frame;
    this.appliedCount += 1;
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) {
      return;
    }
    this.size = { width, height };
  }

  dispose(): void {
    this.isDisposed = true;
  }
}
