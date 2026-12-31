import {
  meters,
  PLAYER_ENTITY_ID,
  type PlayerIntent,
  type SimulationEvent,
  type Tick,
  vec3Meters,
} from "@greyboxed/contracts";
import type { DeterministicPhysicsWorld } from "./physics-world";

const PLAYER_EYE_OFFSET_Y = 0.45;
const INTERACT_RANGE_METERS = meters(6);
const INTERACT_IMPULSE_MAGNITUDE = 5.5;
const INTERACT_UPWARD_IMPULSE = 1.8;

export function computeAimDirection(
  yaw: number,
  pitch: number,
): { readonly x: number; readonly y: number; readonly z: number } {
  const cosPitch = Math.cos(pitch);
  return {
    x: -Math.sin(yaw) * cosPitch,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cosPitch,
  };
}

export function resolvePlayerInteraction(
  stepTick: Tick,
  intent: PlayerIntent,
  physics: DeterministicPhysicsWorld,
): SimulationEvent | null {
  if (!intent.interact) {
    return null;
  }
  const playerPos = physics.readBody(PLAYER_ENTITY_ID).position;
  const eyeOrigin = vec3Meters(playerPos.x, playerPos.y + PLAYER_EYE_OFFSET_Y, playerPos.z);
  const direction = computeAimDirection(intent.lookYaw, intent.lookPitch);
  const hit = physics.castDynamicRay(eyeOrigin, direction, INTERACT_RANGE_METERS, PLAYER_ENTITY_ID);
  if (hit === null) {
    return null;
  }
  physics.applyImpulse(hit.entityId, {
    x: direction.x * INTERACT_IMPULSE_MAGNITUDE,
    y: direction.y * INTERACT_IMPULSE_MAGNITUDE + INTERACT_UPWARD_IMPULSE,
    z: direction.z * INTERACT_IMPULSE_MAGNITUDE,
  });
  return {
    tick: stepTick,
    type: "interacted",
    actorId: PLAYER_ENTITY_ID,
    targetId: hit.entityId,
    distanceMeters: hit.distanceMeters,
    hitPoint: hit.hitPoint,
  };
}
