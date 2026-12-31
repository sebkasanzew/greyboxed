import { type PlayerIntent, type SimulationSnapshot, tick } from "@greyboxed/contracts";
import {
  EMPTY_INTENT,
  hashSnapshot,
  RollbackArenaWorld,
  type RollbackBinaryState,
} from "@greyboxed/sim";
import {
  intentsEqual,
  maxSnapshotPositionError,
  type NetcodeMetrics,
  type NetcodeSessionConfig,
} from "./rollback-duel-bots";
import { pruneMapBelow, SimulatedNetworkPipe } from "./rollback-network-pipe";

const RING_BUFFER_CAPACITY = 128;

interface RingSlot {
  readonly savedState: RollbackBinaryState;
  readonly predictedRemote: PlayerIntent;
  readonly localSnapshot: SimulationSnapshot;
  readonly localSnapshotHash: string;
}

interface AdvanceFrameOutcome {
  readonly didRollback: boolean;
  readonly rollbackDepth: number;
}

interface RollbackSessionOptions {
  readonly now?: () => number;
}

export class RollbackSession {
  readonly config: NetcodeSessionConfig;
  private readonly now: () => number;
  private readonly pipe: SimulatedNetworkPipe;
  private localWorld: RollbackArenaWorld;
  private oracleWorld: RollbackArenaWorld;
  private readonly slots = new Map<number, RingSlot>();
  private readonly localInputs = new Map<number, PlayerIntent>();
  private readonly confirmedRemote = new Map<number, PlayerIntent>();
  private frameIndex = 0;
  private lastRemoteInput: PlayerIntent = EMPTY_INTENT;
  private rollbackCount = 0;
  private totalRollbackTicks = 0;
  private maxRollbackDepth = 0;
  private totalRollbackMs = 0;
  private lastRollbackDepth = 0;
  private bytesPerSnapshot: number;
  private desyncCount = 0;
  private oracleErrorMeters = 0;
  private maxOracleErrorMeters = 0;
  private stallTicks = 0;

  private constructor(
    config: NetcodeSessionConfig,
    localWorld: RollbackArenaWorld,
    oracleWorld: RollbackArenaWorld,
    now: () => number,
  ) {
    this.config = config;
    this.localWorld = localWorld;
    this.oracleWorld = oracleWorld;
    this.now = now;
    this.pipe = new SimulatedNetworkPipe(config.seed, config.rttMs, config.jitterMs);
    this.bytesPerSnapshot = localWorld.takeBinaryState().rapierBytes.byteLength;
    for (let t = 0; t < config.inputDelayTicks; t += 1) {
      this.localInputs.set(t, EMPTY_INTENT);
      this.confirmedRemote.set(t, EMPTY_INTENT);
    }
  }

  static async create(
    config: NetcodeSessionConfig,
    options: RollbackSessionOptions = {},
  ): Promise<RollbackSession> {
    const localWorld = await RollbackArenaWorld.create({ seed: config.seed });
    const oracleWorld = await RollbackArenaWorld.create({ seed: config.seed });
    const now = options.now ?? (() => performance.now());
    return new RollbackSession(config, localWorld, oracleWorld, now);
  }

  advanceFrame(rawPeerA: PlayerIntent, rawPeerB: PlayerIntent): AdvanceFrameOutcome {
    const sendTick = this.frameIndex + this.config.inputDelayTicks;
    this.localInputs.set(sendTick, rawPeerA);
    this.pipe.enqueue(sendTick, this.frameIndex, rawPeerB);

    const earliestDivergent = this.processArrivedPackets();
    let didRollback = false;
    let rollbackDepth = 0;
    if (this.config.mode === "rollback" && earliestDivergent !== undefined) {
      rollbackDepth = this.performRollback(earliestDivergent);
      didRollback = rollbackDepth > 0;
    }

    this.stepLocalWorld();
    this.verifyWithOracle();
    const floor = this.oracleWorld.tick - 2;
    pruneMapBelow(this.slots, floor);
    pruneMapBelow(this.localInputs, floor);
    pruneMapBelow(this.confirmedRemote, floor);
    this.frameIndex += 1;
    return { didRollback, rollbackDepth };
  }

  getSnapshot(): SimulationSnapshot {
    return this.localWorld.getSnapshot();
  }

  getOracleSnapshot(): SimulationSnapshot {
    return this.oracleWorld.getSnapshot();
  }

  getMetrics(): NetcodeMetrics {
    return {
      mode: this.config.mode,
      rttMs: this.config.rttMs,
      jitterMs: this.config.jitterMs,
      inputDelayTicks: this.config.inputDelayTicks,
      tick: this.localWorld.tick,
      confirmedTick: this.oracleWorld.tick,
      rollbackCount: this.rollbackCount,
      totalRollbackTicks: this.totalRollbackTicks,
      maxRollbackDepth: this.maxRollbackDepth,
      totalRollbackMs: this.totalRollbackMs,
      avgRollbackMs: this.rollbackCount > 0 ? this.totalRollbackMs / this.rollbackCount : 0,
      lastRollbackDepth: this.lastRollbackDepth,
      bytesPerSnapshot: this.bytesPerSnapshot,
      desyncCount: this.desyncCount,
      oracleErrorMeters: this.oracleErrorMeters,
      maxOracleErrorMeters: this.maxOracleErrorMeters,
      stallTicks: this.stallTicks,
      packetsInFlight: this.pipe.inFlightCount,
    };
  }

  dispose(): void {
    this.localWorld.dispose();
    this.oracleWorld.dispose();
  }

  private processArrivedPackets(): number | undefined {
    let earliestDivergent: number | undefined;
    for (const pkt of this.pipe.drain(this.frameIndex)) {
      this.confirmedRemote.set(pkt.tick, pkt.intent);
      const slot = this.slots.get(pkt.tick);
      if (
        this.config.mode === "rollback" &&
        pkt.tick < this.localWorld.tick &&
        slot !== undefined &&
        !intentsEqual(pkt.intent, slot.predictedRemote)
      ) {
        earliestDivergent =
          earliestDivergent === undefined ? pkt.tick : Math.min(earliestDivergent, pkt.tick);
      }
    }
    return earliestDivergent;
  }

  private recordAndStep(t: number, peerB: PlayerIntent): void {
    const peerA = this.localInputs.get(t) ?? EMPTY_INTENT;
    const savedState = this.localWorld.takeBinaryState();
    this.bytesPerSnapshot = savedState.rapierBytes.byteLength;
    const out = this.localWorld.stepPair({ tick: tick(t), peerA, peerB });
    this.slots.set(t, {
      savedState,
      predictedRemote: peerB,
      localSnapshot: out.snapshot,
      localSnapshotHash: hashSnapshot(out.snapshot),
    });
  }

  private performRollback(startTick: number): number {
    const restoreSlot = this.slots.get(startTick);
    if (restoreSlot === undefined) {
      return 0;
    }
    const targetTick = this.localWorld.tick;
    const startMs = this.now();
    this.localWorld.restoreBinaryState(restoreSlot.savedState);

    let carryRemote = this.slots.get(startTick - 1)?.predictedRemote ?? EMPTY_INTENT;
    for (let t = startTick; t < targetTick; t += 1) {
      carryRemote = this.confirmedRemote.get(t) ?? carryRemote;
      this.recordAndStep(t, carryRemote);
    }
    this.lastRemoteInput = carryRemote;

    const depth = targetTick - startTick;
    this.rollbackCount += 1;
    this.lastRollbackDepth = depth;
    this.totalRollbackTicks += depth;
    this.maxRollbackDepth = Math.max(this.maxRollbackDepth, depth);
    this.totalRollbackMs += Math.max(0, this.now() - startMs);
    return depth;
  }

  private stepLocalWorld(): void {
    const currentTick = this.localWorld.tick;
    if (this.config.mode === "lockstep") {
      const confirmedB = this.confirmedRemote.get(currentTick);
      if (confirmedB === undefined) {
        this.stallTicks += 1;
        return;
      }
      this.recordAndStep(currentTick, confirmedB);
      this.lastRemoteInput = confirmedB;
      return;
    }

    if (currentTick - this.oracleWorld.tick >= RING_BUFFER_CAPACITY - 4) {
      this.stallTicks += 1;
      return;
    }
    const peerB = this.confirmedRemote.get(currentTick) ?? this.lastRemoteInput;
    this.lastRemoteInput = peerB;
    this.recordAndStep(currentTick, peerB);
  }

  private verifyWithOracle(): void {
    while (this.oracleWorld.tick < this.localWorld.tick) {
      const ot = this.oracleWorld.tick;
      const confirmedB = this.confirmedRemote.get(ot);
      if (confirmedB === undefined) {
        break;
      }
      const out = this.oracleWorld.stepPair({
        tick: ot,
        peerA: this.localInputs.get(ot) ?? EMPTY_INTENT,
        peerB: confirmedB,
      });
      const slot = this.slots.get(ot);
      if (slot !== undefined) {
        if (hashSnapshot(out.snapshot) !== slot.localSnapshotHash) {
          this.desyncCount += 1;
        }
        const err = maxSnapshotPositionError(slot.localSnapshot, out.snapshot);
        this.oracleErrorMeters = err;
        this.maxOracleErrorMeters = Math.max(this.maxOracleErrorMeters, err);
      }
    }
  }
}
