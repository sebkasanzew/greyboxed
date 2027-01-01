import {
  type EntityId,
  type SimulationEvent,
  type Vec3Meters,
  vec3Meters,
} from "@greyboxed/contracts";
import type {
  AudioBufferLike,
  AudioContextLike,
  AudioNodeLike,
  PannerNodeLike,
} from "./audio-context-like";
import { type SpatialCueName, VOICE_RECIPES, type VoiceRecipeId } from "./voice-recipes";
import { synthesizeSamples, ZZFX_SAMPLE_RATE } from "./zzfx-synth";

export type { SpatialCueName };

const PANNER_REF_DISTANCE = 4;
const PANNER_MAX_DISTANCE = 60;
const ENVELOPE_FLOOR = 0.0001;
const LAND_SPEED_DIVISOR = 12;

const bufferCache = new WeakMap<AudioContextLike, Map<VoiceRecipeId, AudioBufferLike>>();

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function disconnectAll(nodes: readonly AudioNodeLike[]): void {
  for (const node of nodes) node.disconnect();
}

function getOrCreateBuffer(ctx: AudioContextLike, id: VoiceRecipeId): AudioBufferLike | null {
  if (ctx.createBuffer === undefined) return null;
  let perCtx = bufferCache.get(ctx);
  if (perCtx === undefined) {
    perCtx = new Map();
    bufferCache.set(ctx, perCtx);
  }
  const cached = perCtx.get(id);
  if (cached !== undefined) return cached;

  const samples = synthesizeSamples(VOICE_RECIPES[id].params);
  const buffer = ctx.createBuffer(1, samples.length, ZZFX_SAMPLE_RATE);
  buffer.getChannelData(0).set(samples);
  perCtx.set(id, buffer);
  return buffer;
}

function createSpatialPanner(
  ctx: AudioContextLike,
  position: Vec3Meters,
  destination: AudioNodeLike,
  when: number,
): PannerNodeLike {
  const panner = ctx.createPanner();
  panner.panningModel = "HRTF";
  panner.distanceModel = "inverse";
  panner.refDistance = PANNER_REF_DISTANCE;
  panner.maxDistance = PANNER_MAX_DISTANCE;
  panner.positionX.setValueAtTime(position.x, when);
  panner.positionY.setValueAtTime(position.y, when);
  panner.positionZ.setValueAtTime(position.z, when);
  panner.connect(destination);
  return panner;
}

function playRecipe(
  ctx: AudioContextLike,
  output: AudioNodeLike,
  id: VoiceRecipeId,
  options: {
    readonly position?: Vec3Meters;
    readonly startOffset?: number;
    readonly volumeScale?: number;
    readonly playbackRate?: number;
  } = {},
): void {
  const recipe = VOICE_RECIPES[id];
  const startTime = ctx.currentTime + (options.startOffset ?? 0);
  const peakGain = recipe.baseGain * (options.volumeScale ?? 1);
  const rate = options.playbackRate ?? 1;
  const target =
    options.position !== undefined
      ? createSpatialPanner(ctx, options.position, output, startTime)
      : output;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(peakGain, startTime);
  gain.connect(target);
  const buffer = getOrCreateBuffer(ctx, id);
  const cleanup = (node: AudioNodeLike): void =>
    disconnectAll(target === output ? [node, gain] : [node, gain, target]);
  if (buffer !== null && ctx.createBufferSource !== undefined) {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(rate, startTime);
    src.connect(gain);
    src.addEventListener("ended", () => cleanup(src));
    src.start(startTime);
    return;
  }
  const end = startTime + recipe.fallbackDuration / Math.max(rate, 0.25);
  const osc = ctx.createOscillator();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(recipe.fallbackHz * rate, startTime);
  gain.gain.setValueAtTime(ENVELOPE_FLOOR, startTime);
  gain.gain.linearRampToValueAtTime(Math.max(peakGain, ENVELOPE_FLOOR), startTime + 0.01);
  gain.gain.exponentialRampToValueAtTime(ENVELOPE_FLOOR, end);
  osc.connect(gain);
  osc.addEventListener("ended", () => cleanup(osc));
  osc.start(startTime);
  osc.stop(end + 0.01);
}

export function playSpatialCue(
  ctx: AudioContextLike,
  output: AudioNodeLike,
  cue: SpatialCueName,
  position?: Vec3Meters,
  options?: { readonly volumeScale?: number; readonly playbackRate?: number },
): void {
  const effectivePosition = cue === "reset" && position === undefined ? undefined : position;
  playRecipe(ctx, output, cue, {
    ...(effectivePosition !== undefined ? { position: effectivePosition } : {}),
    ...(options?.volumeScale !== undefined ? { volumeScale: options.volumeScale } : {}),
    ...(options?.playbackRate !== undefined ? { playbackRate: options.playbackRate } : {}),
  });
}

export interface ListenerPose {
  readonly position: Vec3Meters;
  readonly forward: Vec3Meters;
  readonly up: Vec3Meters;
}

export function playTestSpatialSweep(
  ctx: AudioContextLike,
  output: AudioNodeLike,
  pose: ListenerPose,
): void {
  const { forward: f, up: u, position: p } = pose;
  const rxRaw = f.y * u.z - f.z * u.y;
  const ryRaw = f.z * u.x - f.x * u.z;
  const rzRaw = f.x * u.y - f.y * u.x;
  const rLen = Math.hypot(rxRaw, ryRaw, rzRaw) || 1;
  const rx = rxRaw / rLen;
  const ry = ryRaw / rLen;
  const rz = rzRaw / rLen;

  const at = (right: number, ahead: number): Vec3Meters =>
    vec3Meters(
      p.x + rx * right + f.x * ahead,
      p.y + ry * right + f.y * ahead,
      p.z + rz * right + f.z * ahead,
    );

  playRecipe(ctx, output, "beacon", { position: at(-6, 1.5), startOffset: 0, playbackRate: 0.89 });
  playRecipe(ctx, output, "beacon", { position: at(0, 4), startOffset: 0.24, playbackRate: 1.12 });
  playRecipe(ctx, output, "beacon", {
    position: at(6, 1.5),
    startOffset: 0.48,
    playbackRate: 1.33,
  });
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

const TRIGGER_RECIPES: Readonly<Record<"goal" | "hazard" | "checkpoint", VoiceRecipeId>> = {
  goal: "trigger_goal",
  hazard: "trigger_hazard",
  checkpoint: "trigger_checkpoint",
};

interface ResolvedVoice {
  readonly recipe: VoiceRecipeId;
  readonly position?: Vec3Meters;
  readonly volumeScale?: number;
  readonly playbackRate?: number;
}

function resolveLandVoice(
  entityId: EntityId,
  impactSpeed: number,
  positions: ReadonlyMap<EntityId, Vec3Meters>,
): ResolvedVoice | null {
  const position = positions.get(entityId);
  if (position === undefined) return null;
  const intensity = clamp(impactSpeed / LAND_SPEED_DIVISOR, 0.25, 1.0);
  return { recipe: "land", position, volumeScale: intensity, playbackRate: 0.85 + intensity * 0.3 };
}

function resolveTriggerVoice(
  event: Extract<SimulationEvent, { readonly type: "trigger_entered" | "trigger_exited" }>,
  positions: ReadonlyMap<EntityId, Vec3Meters>,
): ResolvedVoice | null {
  const position = positions.get(event.triggerId) ?? positions.get(event.entityId);
  if (position === undefined) return null;
  const recipe =
    event.type === "trigger_entered" ? TRIGGER_RECIPES[event.triggerKind] : "trigger_exit";
  return { recipe, position };
}

function resolvePositionalVoice(
  recipe: VoiceRecipeId,
  position: Vec3Meters | undefined,
): ResolvedVoice | null {
  return position === undefined ? null : { recipe, position };
}

function resolveEventVoice(
  event: SimulationEvent,
  positions: ReadonlyMap<EntityId, Vec3Meters>,
): ResolvedVoice | null {
  if (event.type === "world_reset") return { recipe: "reset" };
  if (event.type === "interacted") return { recipe: "interact", position: event.hitPoint };
  if (event.type === "jumped") return resolvePositionalVoice("jump", positions.get(event.entityId));
  if (event.type === "landed")
    return resolveLandVoice(event.entityId, event.impactSpeed, positions);
  if (event.type === "collided") {
    return resolvePositionalVoice(
      "collide",
      resolveCollisionPosition(event.entityA, event.entityB, positions),
    );
  }
  return resolveTriggerVoice(event, positions);
}

export function playSimulationEvent(
  ctx: AudioContextLike,
  output: AudioNodeLike,
  event: SimulationEvent,
  positions: ReadonlyMap<EntityId, Vec3Meters>,
): void {
  const voice = resolveEventVoice(event, positions);
  if (voice !== null) playRecipe(ctx, output, voice.recipe, voice);
}
