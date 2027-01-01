import { type PlayerIntent, radians, type SimulationSnapshot } from "@greyboxed/contracts";

export type NetcodeMode = "rollback" | "naive-predict" | "lockstep";

export interface NetcodeSessionConfig {
  readonly rttMs: number;
  readonly jitterMs: number;
  readonly inputDelayTicks: number;
  readonly mode: NetcodeMode;
  readonly seed: number;
}

export interface NetcodeMetrics {
  readonly mode: NetcodeMode;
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

interface DuelBotInputs {
  readonly peerA: PlayerIntent;
  readonly peerB: PlayerIntent;
}

export const LATENCY_MATRIX_PRESETS: readonly NetcodeSessionConfig[] = [
  { mode: "rollback", rttMs: 60, jitterMs: 20, inputDelayTicks: 1, seed: 2026 },
  { mode: "rollback", rttMs: 120, jitterMs: 20, inputDelayTicks: 1, seed: 2026 },
  { mode: "rollback", rttMs: 200, jitterMs: 20, inputDelayTicks: 1, seed: 2026 },
  { mode: "rollback", rttMs: 120, jitterMs: 20, inputDelayTicks: 0, seed: 2026 },
  { mode: "rollback", rttMs: 120, jitterMs: 20, inputDelayTicks: 2, seed: 2026 },
  { mode: "naive-predict", rttMs: 60, jitterMs: 20, inputDelayTicks: 1, seed: 2026 },
  { mode: "naive-predict", rttMs: 120, jitterMs: 20, inputDelayTicks: 1, seed: 2026 },
  { mode: "naive-predict", rttMs: 200, jitterMs: 20, inputDelayTicks: 1, seed: 2026 },
  { mode: "lockstep", rttMs: 120, jitterMs: 20, inputDelayTicks: 1, seed: 2026 },
];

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

export function maxSnapshotPositionError(a: SimulationSnapshot, b: SimulationSnapshot): number {
  let maxErr = 0;
  const count = Math.min(a.entities.length, b.entities.length);
  for (let i = 0; i < count; i += 1) {
    const entA = a.entities[i];
    const entB = b.entities[i];
    if (entA === undefined || entB === undefined) {
      continue;
    }
    const dx = entA.position.x - entB.position.x;
    const dy = entA.position.y - entB.position.y;
    const dz = entA.position.z - entB.position.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > maxErr) {
      maxErr = dist;
    }
  }
  return maxErr;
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
 * Deterministic 2-bot duel generator producing frequent direction reversals,
 * diagonal feints, and jumps so contested collisions and input mispredictions
 * occur reliably across every automated run.
 */
export function sampleDuelBots(currentTick: number): DuelBotInputs {
  const phaseA = Math.floor(currentTick / 19) % 4;
  const moveXA = phaseA === 0 || phaseA === 1 ? 1 : phaseA === 2 ? -0.85 : 0.6;
  const moveZA = (Math.floor(currentTick / 13) % 2 === 0 ? 1 : -1) * 0.7;
  const jumpA = currentTick % 37 === 10;

  const phaseB = Math.floor(currentTick / 17) % 4;
  const moveXB = phaseB === 0 || phaseB === 2 ? -1 : phaseB === 1 ? 0.8 : -0.5;
  const moveZB = (Math.floor(currentTick / 11) % 2 === 0 ? -1 : 1) * 0.75;
  const jumpB = currentTick % 31 === 14;

  return {
    peerA: buildBotIntent(moveXA, moveZA, jumpA),
    peerB: buildBotIntent(moveXB, moveZB, jumpB),
  };
}
