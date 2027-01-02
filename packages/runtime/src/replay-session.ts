import {
  DEFAULT_LEVEL_CONFIG,
  type LevelConfig,
  type LevelConfigInput,
  LevelConfigSchema,
  type Replay,
  type ReplayInput,
  ReplaySchema,
  type SimulationEvent,
  type SimulationSnapshot,
  seconds,
} from "@greyboxed/contracts";
import { hashSnapshot, ReplayMismatchError, SimulationWorld } from "@greyboxed/sim";

export {
  compareReplays,
  createDemoReplays,
  type DemoReplayPair,
  type EntityDelta,
  type ReplayComparison,
  type TickComparison,
} from "./replay-diff";

export interface ReplayCacheMetrics {
  readonly fullBuildMs: number;
  readonly perTickStepMs: number;
  readonly snapshotJsonBytesPerTick: number;
  readonly totalSnapshotJsonBytes: number;
  readonly keyframeSeekMs: number;
  readonly tickCount: number;
  readonly keyframeInterval: number;
  readonly estimatedKeyframeWindowSeekMs: number;
}

const DEFAULT_KEYFRAME_INTERVAL = 60;
const textEncoder = new TextEncoder();

function resolveValidatedLevel(
  replay: Replay,
  levelOverrides: Partial<LevelConfigInput>,
): LevelConfig {
  const level = LevelConfigSchema.parse({ ...DEFAULT_LEVEL_CONFIG, ...levelOverrides });
  if (replay.header.levelId !== level.id) {
    throw new ReplayMismatchError(
      `Replay level mismatch: expected ${level.id}, received ${replay.header.levelId}`,
    );
  }
  return level;
}

async function openReplayWorld(replay: Replay, level: LevelConfig): Promise<SimulationWorld> {
  const world = await SimulationWorld.create({
    seed: replay.header.seed,
    level,
    config: {
      tickRate: replay.header.tickRate,
      fixedTimestepSeconds: seconds(1 / replay.header.tickRate),
    },
  });
  const actual = world.physicsRuntime;
  const expected = replay.header.physicsRuntime;
  if (actual.id !== expected.id || actual.version !== expected.version) {
    world.dispose();
    throw new ReplayMismatchError(
      `Replay physics runtime mismatch: expected ${expected.id}@${expected.version}, active ${actual.id}@${actual.version}`,
    );
  }
  return world;
}

function clampTickIndex(value: number, maxTick: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(maxTick, Math.floor(value)));
}

/** Precomputed replay timeline supporting O(1) scrubbing and per-tick event inspection. */
export class ReplayTimelineSession {
  readonly replay: Replay;
  readonly level: LevelConfig;
  readonly maxTick: number;
  readonly snapshots: readonly SimulationSnapshot[];
  readonly hashes: readonly string[];
  readonly eventsByTick: ReadonlyMap<number, readonly SimulationEvent[]>;
  readonly allEvents: readonly SimulationEvent[];
  readonly metrics: ReplayCacheMetrics;

  private constructor(
    replay: Replay,
    level: LevelConfig,
    snapshots: readonly SimulationSnapshot[],
    hashes: readonly string[],
    eventsByTick: ReadonlyMap<number, readonly SimulationEvent[]>,
    allEvents: readonly SimulationEvent[],
    metrics: ReplayCacheMetrics,
  ) {
    this.replay = replay;
    this.level = level;
    this.maxTick = Math.max(0, snapshots.length - 1);
    this.snapshots = snapshots;
    this.hashes = hashes;
    this.eventsByTick = eventsByTick;
    this.allEvents = allEvents;
    this.metrics = metrics;
  }

  static async create(
    rawReplay: ReplayInput,
    levelOverrides: Partial<LevelConfigInput> = {},
    keyframeInterval = DEFAULT_KEYFRAME_INTERVAL,
  ): Promise<ReplayTimelineSession> {
    const replay = ReplaySchema.parse(rawReplay);
    const level = resolveValidatedLevel(replay, levelOverrides);
    const buildStart = performance.now();
    const world = await openReplayWorld(replay, level);

    const snapshots: SimulationSnapshot[] = [];
    const hashes: string[] = [];
    const eventsByTick = new Map<number, SimulationEvent[]>();
    const allEvents: SimulationEvent[] = [];
    let totalSnapshotJsonBytes = 0;
    let pureStepMs = 0;

    const recordSnapshot = (snapshot: SimulationSnapshot): void => {
      snapshots.push(snapshot);
      hashes.push(hashSnapshot(snapshot));
      totalSnapshotJsonBytes += textEncoder.encode(JSON.stringify(snapshot)).byteLength;
    };

    try {
      recordSnapshot(world.getSnapshot());
      for (const frame of replay.frames) {
        const stepStart = performance.now();
        const output = world.step(frame);
        pureStepMs += performance.now() - stepStart;
        recordSnapshot(output.snapshot);
        if (output.events.length > 0) {
          eventsByTick.set(frame.tick, [...output.events]);
          allEvents.push(...output.events);
        }
      }
    } finally {
      world.dispose();
    }

    const fullBuildMs = performance.now() - buildStart;
    const frameCount = replay.frames.length;
    const perTickStepMs = frameCount > 0 ? pureStepMs / frameCount : 0;
    const snapshotJsonBytesPerTick =
      snapshots.length > 0 ? totalSnapshotJsonBytes / snapshots.length : 0;

    const probe = await ReplayTimelineSession.runResimToTick(
      replay,
      level,
      Math.floor(frameCount / 2),
    );

    return new ReplayTimelineSession(replay, level, snapshots, hashes, eventsByTick, allEvents, {
      fullBuildMs,
      perTickStepMs,
      snapshotJsonBytesPerTick,
      totalSnapshotJsonBytes,
      keyframeSeekMs: probe.elapsedMs,
      tickCount: snapshots.length,
      keyframeInterval,
      estimatedKeyframeWindowSeekMs: (keyframeInterval / 2) * perTickStepMs,
    });
  }

  private static async runResimToTick(
    replay: Replay,
    level: LevelConfig,
    targetTick: number,
  ): Promise<{ snapshot: SimulationSnapshot; elapsedMs: number }> {
    const start = performance.now();
    const world = await openReplayWorld(replay, level);
    try {
      const clamped = clampTickIndex(targetTick, replay.frames.length);
      for (let i = 0; i < clamped; i += 1) {
        const frame = replay.frames[i];
        if (frame !== undefined) {
          world.step(frame);
        }
      }
      return { snapshot: world.getSnapshot(), elapsedMs: performance.now() - start };
    } finally {
      world.dispose();
    }
  }

  getSnapshotAt(targetTick: number): SimulationSnapshot {
    const snapshot = this.snapshots[clampTickIndex(targetTick, this.maxTick)];
    if (snapshot === undefined) {
      throw new RangeError(`Missing snapshot at tick ${String(targetTick)}`);
    }
    return snapshot;
  }

  getHashAt(targetTick: number): string {
    return this.hashes[clampTickIndex(targetTick, this.maxTick)] ?? "";
  }

  getEventsAt(targetTick: number): readonly SimulationEvent[] {
    return Number.isFinite(targetTick) ? (this.eventsByTick.get(Math.floor(targetTick)) ?? []) : [];
  }

  seekViaResim(targetTick: number): Promise<{ snapshot: SimulationSnapshot; elapsedMs: number }> {
    return ReplayTimelineSession.runResimToTick(this.replay, this.level, targetTick);
  }
}
