import { type PlayerIntent, type SimulationSnapshot, seed } from "@greyboxed/contracts";
import { SeededPrng } from "@greyboxed/sim";

const TICK_MS = 1000 / 60;

export interface RollbackSessionConfig {
  readonly rttMs: number;
  readonly jitterMs: number;
  readonly inputDelayTicks: number;
  readonly seed: number;
}

export interface RollbackMetrics {
  readonly rttMs: number;
  readonly jitterMs: number;
  readonly inputDelayTicks: number;
  readonly tick: number;
  readonly confirmedTick: number;
  readonly rollbackCount: number;
  readonly totalRollbackTicks: number;
  readonly maxRollbackDepth: number;
  readonly totalRollbackMs: number;
  readonly avgRollbackMs: number;
  readonly lastRollbackDepth: number;
  readonly bytesPerSnapshot: number;
  readonly desyncCount: number;
  readonly oracleErrorMeters: number;
  readonly maxOracleErrorMeters: number;
  readonly stallTicks: number;
  readonly packetsInFlight: number;
}

/** Returns true when two {@link PlayerIntent} objects are field-for-field equal. */
export function intentsEqual(a: PlayerIntent, b: PlayerIntent): boolean {
  return (
    a.moveX === b.moveX &&
    a.moveZ === b.moveZ &&
    a.lookYaw === b.lookYaw &&
    a.lookPitch === b.lookPitch &&
    a.jump === b.jump &&
    a.interact === b.interact &&
    a.reset === b.reset
  );
}

/** Returns the maximum Euclidean entity position error (meters) between two snapshots. */
export function maxSnapshotPositionError(a: SimulationSnapshot, b: SimulationSnapshot): number {
  let maxErr = 0;
  const count = Math.min(a.entities.length, b.entities.length);
  for (let i = 0; i < count; i += 1) {
    const entA = a.entities[i];
    const entB = b.entities[i];
    if (entA === undefined || entB === undefined) {
      continue;
    }
    const dist = Math.hypot(
      entA.position.x - entB.position.x,
      entA.position.y - entB.position.y,
      entA.position.z - entB.position.z,
    );
    if (dist > maxErr) {
      maxErr = dist;
    }
  }
  return maxErr;
}

interface InFlightPacket {
  readonly tick: number;
  readonly arrivalTick: number;
  readonly intent: PlayerIntent;
}

interface DrainedPacket {
  readonly tick: number;
  readonly intent: PlayerIntent;
}

export class SimulatedNetworkPipe {
  private readonly prng: SeededPrng;
  private readonly rttMs: number;
  private readonly jitterMs: number;
  private readonly inFlight: InFlightPacket[] = [];

  constructor(baseSeed: number, rttMs: number, jitterMs: number) {
    this.prng = new SeededPrng(seed(baseSeed + 7919));
    this.rttMs = rttMs;
    this.jitterMs = jitterMs;
  }

  get inFlightCount(): number {
    return this.inFlight.length;
  }

  enqueue(packetTick: number, sendFrame: number, intent: PlayerIntent): void {
    const jitter = this.jitterMs > 0 ? this.prng.nextRange(-this.jitterMs, this.jitterMs) : 0;
    const oneWayMs = Math.max(0, this.rttMs / 2 + jitter);
    this.inFlight.push({
      tick: packetTick,
      arrivalTick: sendFrame + Math.round(oneWayMs / TICK_MS),
      intent,
    });
  }

  drain(currentFrame: number): readonly DrainedPacket[] {
    const arrived: DrainedPacket[] = [];
    let writeIdx = 0;
    for (let i = 0; i < this.inFlight.length; i += 1) {
      const pkt = this.inFlight[i];
      if (pkt === undefined) {
        continue;
      }
      if (pkt.arrivalTick <= currentFrame) {
        arrived.push({ tick: pkt.tick, intent: pkt.intent });
      } else {
        this.inFlight[writeIdx] = pkt;
        writeIdx += 1;
      }
    }
    this.inFlight.length = writeIdx;
    return arrived;
  }
}

export function pruneMapBelow(map: Map<number, unknown>, floor: number): void {
  for (const key of map.keys()) {
    if (key < floor) {
      map.delete(key);
    }
  }
}
