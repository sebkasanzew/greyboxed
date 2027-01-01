import { type PlayerIntent, radians, type SimulationSnapshot } from "@greyboxed/contracts";
import { ARENA_HALF_EXTENT } from "@greyboxed/sim";
import {
  type RollbackMetrics,
  RollbackSession,
  type RollbackSessionConfig,
} from "../src/rollback-session";

interface BotPositions {
  readonly peerAX: number;
  readonly peerAZ: number;
  readonly peerBX: number;
  readonly peerBZ: number;
}

interface DuelBotInputs {
  readonly peerA: PlayerIntent;
  readonly peerB: PlayerIntent;
}

interface RollbackVerificationRow extends RollbackMetrics {
  readonly maxAbsCoordMeters: number;
  readonly minYMeters: number;
  readonly stayedInBounds: boolean;
}

export type RollbackVerificationResult = readonly RollbackVerificationRow[];

const CENTER_STEER_THRESHOLD = 5.0;
const CENTER_STEER_GAIN = 0.28;

const ROLLBACK_VERIFICATION_PRESETS: readonly RollbackSessionConfig[] = [
  { rttMs: 60, jitterMs: 20, inputDelayTicks: 1, seed: 2026 },
  { rttMs: 120, jitterMs: 20, inputDelayTicks: 1, seed: 2026 },
  { rttMs: 200, jitterMs: 20, inputDelayTicks: 1, seed: 2026 },
  { rttMs: 120, jitterMs: 20, inputDelayTicks: 0, seed: 2026 },
  { rttMs: 120, jitterMs: 20, inputDelayTicks: 2, seed: 2026 },
];

export function extractBotPositions(snapshot: SimulationSnapshot): BotPositions {
  const peerA = snapshot.entities[0]?.position;
  const peerB = snapshot.entities[1]?.position;
  return {
    peerAX: peerA?.x ?? -2.5,
    peerAZ: peerA?.z ?? 0,
    peerBX: peerB?.x ?? 2.5,
    peerBZ: peerB?.z ?? 0,
  };
}

function clampUnit(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

function steerAxis(base: number, coord: number): number {
  if (Math.abs(coord) <= CENTER_STEER_THRESHOLD) {
    return clampUnit(base);
  }
  const overshoot = Math.abs(coord) - CENTER_STEER_THRESHOLD;
  const pullTowardZero = -Math.sign(coord) * Math.min(1, 0.35 + overshoot * CENTER_STEER_GAIN);
  return clampUnit(base * 0.35 + pullTowardZero);
}

function buildBotIntent(moveX: number, moveZ: number, jump: boolean): PlayerIntent {
  return {
    moveX,
    moveZ,
    lookYaw: radians(0),
    lookPitch: radians(0),
    jump,
    interact: false,
    reset: false,
  };
}

/**
 * Deterministic zero-mean, position-aware 2-bot duel generator.
 * Base waves sum symmetrically to 0 so neither peer drifts into a wall,
 * and positions beyond ±5 m smoothly steer back toward the center duel zone.
 */
export function sampleDuelBots(currentTick: number, positions?: BotPositions): DuelBotInputs {
  const baseXA = Math.sin(currentTick * 0.11);
  const baseZA = Math.cos(currentTick * 0.13) * 0.8;
  const jumpA = currentTick % 37 === 10;

  const baseXB = -Math.sin(currentTick * 0.12 + 0.7);
  const baseZB = Math.sin(currentTick * 0.15 + 1.1) * 0.8;
  const jumpB = currentTick % 31 === 14;

  const pxA = positions?.peerAX ?? 0;
  const pzA = positions?.peerAZ ?? 0;
  const pxB = positions?.peerBX ?? 0;
  const pzB = positions?.peerBZ ?? 0;

  return {
    peerA: buildBotIntent(steerAxis(baseXA, pxA), steerAxis(baseZA, pzA), jumpA),
    peerB: buildBotIntent(steerAxis(baseXB, pxB), steerAxis(baseZB, pzB), jumpB),
  };
}

interface BoundsTracker {
  maxAbsCoordMeters: number;
  minYMeters: number;
  stayedInBounds: boolean;
}

export function createBoundsTracker(): BoundsTracker {
  return { maxAbsCoordMeters: 0, minYMeters: Number.POSITIVE_INFINITY, stayedInBounds: true };
}

export function recordPlayerBounds(tracker: BoundsTracker, snapshot: SimulationSnapshot): void {
  for (let i = 0; i < 2; i += 1) {
    const pos = snapshot.entities[i]?.position;
    if (pos === undefined) {
      continue;
    }
    const maxAbs = Math.max(Math.abs(pos.x), Math.abs(pos.z));
    if (maxAbs > tracker.maxAbsCoordMeters) {
      tracker.maxAbsCoordMeters = maxAbs;
    }
    if (pos.y < tracker.minYMeters) {
      tracker.minYMeters = pos.y;
    }
    if (maxAbs > ARENA_HALF_EXTENT || pos.y < 0) {
      tracker.stayedInBounds = false;
    }
  }
}

export async function runSingleRollbackCase(
  config: RollbackSessionConfig,
  ticksPerCase: number,
): Promise<RollbackVerificationRow> {
  const session = await RollbackSession.create(config);
  const bounds = createBoundsTracker();
  try {
    for (let t = 0; t < ticksPerCase; t += 1) {
      const positions = extractBotPositions(session.getSnapshot());
      const inputs = sampleDuelBots(t, positions);
      session.advanceFrame(inputs.peerA, inputs.peerB);
      recordPlayerBounds(bounds, session.getSnapshot());
    }
    return {
      ...session.getMetrics(),
      maxAbsCoordMeters: bounds.maxAbsCoordMeters,
      minYMeters: Number.isFinite(bounds.minYMeters) ? bounds.minYMeters : 0,
      stayedInBounds: bounds.stayedInBounds,
    };
  } finally {
    session.dispose();
  }
}

export async function runRollbackVerification(
  ticksPerCase = 600,
): Promise<RollbackVerificationResult> {
  return Promise.all(
    ROLLBACK_VERIFICATION_PRESETS.map((preset) => runSingleRollbackCase(preset, ticksPerCase)),
  );
}
