import {
  FIXED_TIMESTEP_SECONDS,
  MAX_FRAME_DELTA_SECONDS,
  type Seconds,
} from "@greyboxed/contracts";

export interface StepResult {
  readonly ticks: number;
  readonly alpha: number;
}

const ACCUMULATOR_EPSILON = 1e-12;

/** Fixed-timestep accumulator converting variable frame deltas into discrete tick counts and alpha. */
export class FixedTimestepAccumulator {
  private readonly fixedTimestep: number;
  private readonly maxFrameDelta: number;
  private accumulator = 0;

  constructor(
    fixedTimestep: Seconds = FIXED_TIMESTEP_SECONDS,
    maxFrameDelta: Seconds = MAX_FRAME_DELTA_SECONDS,
  ) {
    if (!Number.isFinite(fixedTimestep) || fixedTimestep <= 0) {
      throw new RangeError("fixedTimestep must be a positive finite number");
    }
    if (!Number.isFinite(maxFrameDelta) || maxFrameDelta < fixedTimestep) {
      throw new RangeError("maxFrameDelta must be >= fixedTimestep");
    }
    this.fixedTimestep = fixedTimestep;
    this.maxFrameDelta = maxFrameDelta;
  }

  accumulate(rawDeltaSeconds: number): StepResult {
    const safeDelta = Number.isFinite(rawDeltaSeconds) ? rawDeltaSeconds : 0;
    const clampedDelta = Math.min(Math.max(safeDelta, 0), this.maxFrameDelta);
    this.accumulator += clampedDelta;

    let ticks = 0;
    while (this.accumulator + ACCUMULATOR_EPSILON >= this.fixedTimestep) {
      this.accumulator -= this.fixedTimestep;
      ticks += 1;
    }

    if (this.accumulator < 0) {
      this.accumulator = 0;
    }

    const alpha = Math.min(this.accumulator / this.fixedTimestep, 1);
    return { ticks, alpha };
  }

  reset(): void {
    this.accumulator = 0;
  }
}
