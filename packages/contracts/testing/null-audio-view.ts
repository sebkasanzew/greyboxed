import type { AudioViewPort, RenderFrame, SimulationEvent } from "../src";

export class NullAudioView implements AudioViewPort {
  readonly backend = "null";
  private isMuted = false;
  private appliedCount = 0;
  private isDisposed = false;
  private readonly recordedEvents: SimulationEvent[] = [];

  get muted(): boolean {
    return this.isMuted;
  }

  get frameCount(): number {
    return this.appliedCount;
  }

  get emittedEvents(): readonly SimulationEvent[] {
    return this.recordedEvents;
  }

  get disposed(): boolean {
    return this.isDisposed;
  }

  setMuted(muted: boolean): void {
    this.isMuted = muted;
  }

  applyFrame(frame: RenderFrame): void {
    if (this.isDisposed) {
      throw new Error("Cannot apply frame to disposed AudioViewPort");
    }
    this.appliedCount += 1;
    for (const event of frame.events) {
      this.recordedEvents.push(event);
    }
  }

  dispose(): void {
    this.isDisposed = true;
  }
}
