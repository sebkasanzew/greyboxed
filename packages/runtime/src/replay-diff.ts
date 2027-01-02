import {
  DEFAULT_LEVEL_CONFIG,
  DEFAULT_SEED,
  DEFAULT_TICK_RATE,
  type EntityId,
  type EntitySnapshot,
  type PlayerIntentInput,
  type Replay,
  type SimulationSnapshot,
  tick,
  type Vec3Meters,
  type Vec3MetersPerSecond,
} from "@greyboxed/contracts";
import {
  createInputFrame,
  EMPTY_INTENT,
  RAPIER_PHYSICS_RUNTIME,
  ReplayRecorder,
} from "@greyboxed/sim";
import type { ReplayTimelineSession } from "./replay-session";

export interface TickComparison {
  readonly tick: number;
  readonly hashA: string;
  readonly hashB: string;
  readonly diverged: boolean;
}

export interface EntityDelta {
  readonly id: EntityId;
  readonly posA: Vec3Meters | null;
  readonly posB: Vec3Meters | null;
  readonly velA: Vec3MetersPerSecond | null;
  readonly velB: Vec3MetersPerSecond | null;
  readonly dx: number | null;
  readonly dy: number | null;
  readonly dz: number | null;
  readonly deltaMeters: number | null;
  readonly deltaSpeed: number | null;
}

export interface ReplayComparison {
  readonly maxTick: number;
  readonly tickComparisons: readonly TickComparison[];
  readonly firstDivergentTick: number | null;
  entityDeltasAt(targetTick: number): readonly EntityDelta[];
}

export interface DemoReplayPair {
  readonly baseline: Replay;
  readonly candidate: Replay;
}

const DEMO_TICK_COUNT = 180;
const DEMO_DIVERGENCE_INPUT_TICK = 74;

function partialEntityDelta(
  id: EntityId,
  a: EntitySnapshot | undefined,
  b: EntitySnapshot | undefined,
): EntityDelta {
  return {
    id,
    posA: a?.position ?? null,
    posB: b?.position ?? null,
    velA: a?.velocity ?? null,
    velB: b?.velocity ?? null,
    dx: null,
    dy: null,
    dz: null,
    deltaMeters: null,
    deltaSpeed: null,
  };
}

function buildOneEntityDelta(
  id: EntityId,
  a: EntitySnapshot | undefined,
  b: EntitySnapshot | undefined,
): EntityDelta {
  if (!a || !b) {
    return partialEntityDelta(id, a, b);
  }
  const dx = b.position.x - a.position.x;
  const dy = b.position.y - a.position.y;
  const dz = b.position.z - a.position.z;
  return {
    id,
    posA: a.position,
    posB: b.position,
    velA: a.velocity,
    velB: b.velocity,
    dx,
    dy,
    dz,
    deltaMeters: Math.hypot(dx, dy, dz),
    deltaSpeed: Math.hypot(
      b.velocity.x - a.velocity.x,
      b.velocity.y - a.velocity.y,
      b.velocity.z - a.velocity.z,
    ),
  };
}

function computeEntityDeltas(snapA: SimulationSnapshot, snapB: SimulationSnapshot): EntityDelta[] {
  const mapA = new Map<EntityId, EntitySnapshot>(snapA.entities.map((e) => [e.id, e]));
  const mapB = new Map<EntityId, EntitySnapshot>(snapB.entities.map((e) => [e.id, e]));
  const ids = Array.from(new Set([...mapA.keys(), ...mapB.keys()])).toSorted();
  return ids.map((id) => buildOneEntityDelta(id, mapA.get(id), mapB.get(id)));
}

/** Compares two {@link ReplayTimelineSession} timelines tick-by-tick and reports divergence. */
export function compareReplays(
  baseline: ReplayTimelineSession,
  candidate: ReplayTimelineSession,
): ReplayComparison {
  const maxTick = Math.max(baseline.maxTick, candidate.maxTick);
  const tickComparisons: TickComparison[] = [];
  let firstDivergentTick: number | null = null;

  for (let t = 0; t <= maxTick; t += 1) {
    const hashA = t <= baseline.maxTick ? baseline.getHashAt(t) : "";
    const hashB = t <= candidate.maxTick ? candidate.getHashAt(t) : "";
    const diverged = hashA !== hashB;
    if (diverged && firstDivergentTick === null) {
      firstDivergentTick = t;
    }
    tickComparisons.push({ tick: t, hashA, hashB, diverged });
  }

  return {
    maxTick,
    tickComparisons,
    firstDivergentTick,
    entityDeltasAt(targetTick: number): readonly EntityDelta[] {
      return computeEntityDeltas(
        baseline.getSnapshotAt(targetTick),
        candidate.getSnapshotAt(targetTick),
      );
    },
  };
}

function buildDemoIntent(frameTick: number, perturbed: boolean): PlayerIntentInput {
  if (frameTick === 155) {
    return { ...EMPTY_INTENT, reset: true };
  }
  if (frameTick < DEMO_DIVERGENCE_INPUT_TICK) {
    return { ...EMPTY_INTENT, moveX: 0.4, moveZ: -0.75, jump: frameTick === 20 };
  }
  if (perturbed) {
    return {
      ...EMPTY_INTENT,
      moveX: -1,
      moveZ: -0.35,
      lookYaw: 0.25,
      jump: frameTick === 92,
    };
  }
  return { ...EMPTY_INTENT, moveX: 0.5, moveZ: -0.75, jump: frameTick === 84 };
}

/** Generates a baseline and perturbed pair of demo replays that diverge at tick 75. */
export function createDemoReplays(): DemoReplayPair {
  const header = {
    seed: DEFAULT_SEED,
    levelId: DEFAULT_LEVEL_CONFIG.id,
    tickRate: DEFAULT_TICK_RATE,
    physicsRuntime: RAPIER_PHYSICS_RUNTIME,
  };
  const baseRecorder = new ReplayRecorder(header);
  const candidateRecorder = new ReplayRecorder(header);
  // Input frame tick 74 produces the first post-step snapshot divergence at tick 75.
  for (let i = 0; i < DEMO_TICK_COUNT; i += 1) {
    baseRecorder.record(createInputFrame(tick(i), buildDemoIntent(i, false)));
    candidateRecorder.record(createInputFrame(tick(i), buildDemoIntent(i, true)));
  }
  return {
    baseline: baseRecorder.build(),
    candidate: candidateRecorder.build(),
  };
}
