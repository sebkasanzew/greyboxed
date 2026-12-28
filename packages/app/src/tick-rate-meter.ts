const WINDOW_MS = 250;

export class TickRateMeter {
  private windowStartMs: number;
  private ticksInWindow = 0;
  private rate = 0;

  constructor(nowMs: number) {
    this.windowStartMs = nowMs;
  }

  get ticksPerSecond(): number {
    return this.rate;
  }

  record(ticks: number, nowMs: number): void {
    this.ticksInWindow += ticks;
    const elapsed = nowMs - this.windowStartMs;
    if (elapsed >= WINDOW_MS) {
      this.rate = (this.ticksInWindow * 1000) / elapsed;
      this.ticksInWindow = 0;
      this.windowStartMs = nowMs;
    }
  }
}
