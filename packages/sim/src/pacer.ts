import {
  FIXED_TIMESTEP_SECONDS,
  type InputFrame,
  type InputSource,
  MAX_FRAME_DELTA_SECONDS,
  MAX_IN_FLIGHT_TICKS,
  type RenderFrame,
  type Seconds,
  type SimulationEvent,
  type SimulationSnapshot,
  type SimulationStepOutput,
  type SnapshotPair,
  seconds,
  type Tick,
  tick,
} from "@greyboxed/contracts";
import { clampAlpha, interpolateSnapshots } from "./interpolate";
import { FixedTimestepAccumulator } from "./loop";

export interface SimulationPacerOptions {
  readonly initialSnapshot: SimulationSnapshot;
  readonly fixedTimestep?: Seconds;
  readonly maxFrameDelta?: Seconds;
  readonly maxInFlightTicks?: number;
}

/** Paces simulation tick dispatch and produces coherent interpolated {@link RenderFrame} outputs. */
export class SimulationFramePacer {
  private readonly accumulator: FixedTimestepAccumulator;
  private readonly maxInFlightTicks: number;
  private pair: SnapshotPair;
  private scheduledTick: Tick;
  private pendingEvents: SimulationEvent[] = [];

  constructor(options: SimulationPacerOptions) {
    const maxInFlight = options.maxInFlightTicks ?? MAX_IN_FLIGHT_TICKS;
    if (!Number.isInteger(maxInFlight) || maxInFlight <= 0) {
      throw new RangeError("maxInFlightTicks must be a positive integer");
    }
    this.accumulator = new FixedTimestepAccumulator(
      options.fixedTimestep ?? FIXED_TIMESTEP_SECONDS,
      options.maxFrameDelta ?? MAX_FRAME_DELTA_SECONDS,
    );
    this.maxInFlightTicks = maxInFlight;
    this.pair = { previous: options.initialSnapshot, current: options.initialSnapshot };
    this.scheduledTick = options.initialSnapshot.tick;
  }

  get snapshots(): SnapshotPair {
    return this.pair;
  }

  get inFlightTicks(): number {
    return this.scheduledTick - this.pair.current.tick;
  }

  reset(initialSnapshot: SimulationSnapshot): void {
    this.accumulator.reset();
    this.pair = { previous: initialSnapshot, current: initialSnapshot };
    this.scheduledTick = initialSnapshot.tick;
    this.pendingEvents = [];
  }

  ingestStepOutput(output: SimulationStepOutput): void {
    this.pair = {
      previous: this.pair.current,
      current: output.snapshot,
    };
    for (const event of output.events) {
      this.pendingEvents.push(event);
    }
  }

  paceFrame(
    rawDeltaSeconds: number,
    inputSource: InputSource,
    dispatchInput: (frame: InputFrame) => void,
  ): RenderFrame {
    const safeDt = seconds(
      Number.isFinite(rawDeltaSeconds) && rawDeltaSeconds > 0 ? rawDeltaSeconds : 0,
    );
    const { ticks, alpha } = this.accumulator.accumulate(safeDt);
    const availableBudget = Math.max(0, this.maxInFlightTicks - this.inFlightTicks);
    const ticksToDispatch = Math.min(ticks, availableBudget);

    for (let i = 0; i < ticksToDispatch; i += 1) {
      const targetTick = this.scheduledTick;
      this.scheduledTick = tick(targetTick + 1);
      dispatchInput(inputSource.sampleFrame(targetTick));
    }

    let coherentAlpha = 1;
    if (this.pair.current.tick > this.pair.previous.tick) {
      const renderCursor = this.scheduledTick - 1 + alpha;
      coherentAlpha = clampAlpha(renderCursor - this.pair.previous.tick);
    }

    const drainedEvents = this.pendingEvents;
    this.pendingEvents = [];
    return interpolateSnapshots(this.pair, coherentAlpha, safeDt, drainedEvents);
  }
}
