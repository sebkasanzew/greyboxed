import { type PlayerIntent, seed } from "@greyboxed/contracts";
import { SeededPrng } from "@greyboxed/sim";

const TICK_MS = 1000 / 60;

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
