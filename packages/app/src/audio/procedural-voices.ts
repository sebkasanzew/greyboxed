import {
  type EntityId,
  type SimulationEvent,
  type Vec3Meters,
  vec3Meters,
} from "@greyboxed/contracts";
import type { AudioContextLike, AudioNodeLike, PannerNodeLike } from "./audio-context-like";

const PANNER_REF_DISTANCE = 2;
const PANNER_MAX_DISTANCE = 60;
const ENVELOPE_FLOOR = 0.0001;
const STOP_TAIL_SECONDS = 0.01;

const JUMP_START_HZ = 220;
const JUMP_END_HZ = 440;
const JUMP_DURATION_SECONDS = 0.11;
const JUMP_PEAK_GAIN = 0.22;

const LAND_START_HZ = 140;
const LAND_END_HZ = 48;
const LAND_DURATION_SECONDS = 0.14;
const LAND_SPEED_DIVISOR = 12;
const LAND_MIN_INTENSITY = 0.15;
const LAND_MAX_INTENSITY = 1.0;
const LAND_MAX_GAIN = 0.36;
const LAND_BASE_CUTOFF_HZ = 220;
const LAND_CUTOFF_RANGE_HZ = 680;

const COLLIDE_LOW_HZ = 320;
const COLLIDE_HIGH_HZ = 510;
const COLLIDE_FILTER_HZ = 440;
const COLLIDE_FILTER_Q = 4;
const COLLIDE_DURATION_SECONDS = 0.09;
const COLLIDE_PEAK_GAIN = 0.24;

const RESET_NOTE_1_HZ = 523.25;
const RESET_NOTE_2_HZ = 659.25;
const RESET_NOTE_GAP_SECONDS = 0.09;
const RESET_NOTE_1_DURATION = 0.16;
const RESET_NOTE_2_DURATION = 0.22;
const RESET_PEAK_GAIN = 0.16;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function createSpatialPanner(
  ctx: AudioContextLike,
  position: Vec3Meters,
  destination: AudioNodeLike,
): PannerNodeLike {
  const panner = ctx.createPanner();
  panner.panningModel = "HRTF";
  panner.distanceModel = "inverse";
  panner.refDistance = PANNER_REF_DISTANCE;
  panner.maxDistance = PANNER_MAX_DISTANCE;
  const now = ctx.currentTime;
  panner.positionX.setValueAtTime(position.x, now);
  panner.positionY.setValueAtTime(position.y, now);
  panner.positionZ.setValueAtTime(position.z, now);
  panner.connect(destination);
  return panner;
}

function disconnectAll(nodes: readonly AudioNodeLike[]): void {
  for (const node of nodes) {
    node.disconnect();
  }
}

function resolveCollisionPosition(
  entityA: EntityId,
  entityB: EntityId,
  positions: ReadonlyMap<EntityId, Vec3Meters>,
): Vec3Meters | undefined {
  const posA = positions.get(entityA);
  const posB = positions.get(entityB);
  if (posA !== undefined && posB !== undefined) {
    return vec3Meters((posA.x + posB.x) / 2, (posA.y + posB.y) / 2, (posA.z + posB.z) / 2);
  }
  return posA ?? posB;
}

function playJump(ctx: AudioContextLike, output: AudioNodeLike, position: Vec3Meters): void {
  const now = ctx.currentTime;
  const end = now + JUMP_DURATION_SECONDS;
  const panner = createSpatialPanner(ctx, position, output);
  const gain = ctx.createGain();
  const osc = ctx.createOscillator();

  osc.type = "triangle";
  osc.frequency.setValueAtTime(JUMP_START_HZ, now);
  osc.frequency.exponentialRampToValueAtTime(JUMP_END_HZ, end);

  gain.gain.setValueAtTime(ENVELOPE_FLOOR, now);
  gain.gain.linearRampToValueAtTime(JUMP_PEAK_GAIN, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(ENVELOPE_FLOOR, end);

  osc.connect(gain);
  gain.connect(panner);
  osc.addEventListener("ended", () => {
    disconnectAll([osc, gain, panner]);
  });
  osc.start(now);
  osc.stop(end + STOP_TAIL_SECONDS);
}

function playLand(
  ctx: AudioContextLike,
  output: AudioNodeLike,
  position: Vec3Meters,
  impactSpeed: number,
): void {
  const intensity = clamp(impactSpeed / LAND_SPEED_DIVISOR, LAND_MIN_INTENSITY, LAND_MAX_INTENSITY);
  const now = ctx.currentTime;
  const end = now + LAND_DURATION_SECONDS;
  const panner = createSpatialPanner(ctx, position, output);
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  const osc = ctx.createOscillator();

  filter.type = "lowpass";
  filter.frequency.setValueAtTime(LAND_BASE_CUTOFF_HZ + LAND_CUTOFF_RANGE_HZ * intensity, now);
  filter.Q.setValueAtTime(1.2, now);

  osc.type = "triangle";
  osc.frequency.setValueAtTime(LAND_START_HZ, now);
  osc.frequency.exponentialRampToValueAtTime(LAND_END_HZ, end);

  gain.gain.setValueAtTime(ENVELOPE_FLOOR, now);
  gain.gain.linearRampToValueAtTime(LAND_MAX_GAIN * intensity, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(ENVELOPE_FLOOR, end);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(panner);
  osc.addEventListener("ended", () => {
    disconnectAll([osc, filter, gain, panner]);
  });
  osc.start(now);
  osc.stop(end + STOP_TAIL_SECONDS);
}

function playCollide(ctx: AudioContextLike, output: AudioNodeLike, position: Vec3Meters): void {
  const now = ctx.currentTime;
  const end = now + COLLIDE_DURATION_SECONDS;
  const panner = createSpatialPanner(ctx, position, output);
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  const oscLow = ctx.createOscillator();
  const oscHigh = ctx.createOscillator();

  filter.type = "bandpass";
  filter.frequency.setValueAtTime(COLLIDE_FILTER_HZ, now);
  filter.Q.setValueAtTime(COLLIDE_FILTER_Q, now);

  oscLow.type = "triangle";
  oscLow.frequency.setValueAtTime(COLLIDE_LOW_HZ, now);
  oscHigh.type = "square";
  oscHigh.frequency.setValueAtTime(COLLIDE_HIGH_HZ, now);

  gain.gain.setValueAtTime(ENVELOPE_FLOOR, now);
  gain.gain.linearRampToValueAtTime(COLLIDE_PEAK_GAIN, now + 0.006);
  gain.gain.exponentialRampToValueAtTime(ENVELOPE_FLOOR, end);

  oscLow.connect(filter);
  oscHigh.connect(filter);
  filter.connect(gain);
  gain.connect(panner);
  oscLow.addEventListener("ended", () => {
    disconnectAll([oscLow, oscHigh, filter, gain, panner]);
  });
  oscLow.start(now);
  oscHigh.start(now);
  oscLow.stop(end + STOP_TAIL_SECONDS);
  oscHigh.stop(end + STOP_TAIL_SECONDS);
}

function playChimeNote(
  ctx: AudioContextLike,
  output: AudioNodeLike,
  frequencyHz: number,
  startTime: number,
  duration: number,
): void {
  const end = startTime + duration;
  const gain = ctx.createGain();
  const osc = ctx.createOscillator();

  osc.type = "sine";
  osc.frequency.setValueAtTime(frequencyHz, startTime);

  gain.gain.setValueAtTime(ENVELOPE_FLOOR, startTime);
  gain.gain.linearRampToValueAtTime(RESET_PEAK_GAIN, startTime + 0.015);
  gain.gain.exponentialRampToValueAtTime(ENVELOPE_FLOOR, end);

  osc.connect(gain);
  gain.connect(output);
  osc.addEventListener("ended", () => {
    disconnectAll([osc, gain]);
  });
  osc.start(startTime);
  osc.stop(end + STOP_TAIL_SECONDS);
}

function playResetChime(ctx: AudioContextLike, output: AudioNodeLike): void {
  const now = ctx.currentTime;
  playChimeNote(ctx, output, RESET_NOTE_1_HZ, now, RESET_NOTE_1_DURATION);
  playChimeNote(ctx, output, RESET_NOTE_2_HZ, now + RESET_NOTE_GAP_SECONDS, RESET_NOTE_2_DURATION);
}

export function playSimulationEvent(
  ctx: AudioContextLike,
  output: AudioNodeLike,
  event: SimulationEvent,
  positions: ReadonlyMap<EntityId, Vec3Meters>,
): void {
  if (event.type === "world_reset") {
    playResetChime(ctx, output);
    return;
  }
  if (event.type === "jumped") {
    const position = positions.get(event.entityId);
    if (position !== undefined) {
      playJump(ctx, output, position);
    }
    return;
  }
  if (event.type === "landed") {
    const position = positions.get(event.entityId);
    if (position !== undefined) {
      playLand(ctx, output, position, event.impactSpeed);
    }
    return;
  }
  const midpoint = resolveCollisionPosition(event.entityA, event.entityB, positions);
  if (midpoint !== undefined) {
    playCollide(ctx, output, midpoint);
  }
}
