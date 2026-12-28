import {
  type EntityId,
  type LevelPropSpawn,
  type MetersPerSecond,
  metersPerSecond,
  PLAYER_ENTITY_ID,
  type PlayerIntent,
  type Quat,
  type SimulationEvent,
  type Tick,
  type Vec3Meters,
  type Vec3MetersPerSecond,
  vec3Meters,
  vec3MetersPerSecond,
  yawToQuat,
} from "@greyboxed/contracts";
import type { SeededPrng } from "./prng";

const MAX_JUMP_VERTICAL_VELOCITY = 0.1;

export function resolvePropSpawnPosition(propSpec: LevelPropSpawn, prng: SeededPrng): Vec3Meters {
  const range = propSpec.randomXz;
  if (range === undefined) {
    return propSpec.position;
  }
  return vec3Meters(
    prng.nextRange(range.minX, range.maxX),
    propSpec.position.y,
    prng.nextRange(range.minZ, range.maxZ),
  );
}

interface PlayerKinematicsResult {
  readonly velocity: Vec3MetersPerSecond;
  readonly rotation: Quat;
  readonly jumped: boolean;
}

export function computePlayerKinematics(
  intent: PlayerIntent,
  moveSpeed: MetersPerSecond,
  jumpSpeed: MetersPerSecond,
  wasGrounded: boolean,
  currentVelocityY: MetersPerSecond,
): PlayerKinematicsResult {
  let localX = intent.moveX;
  let localZ = intent.moveZ;
  const magnitude = Math.hypot(localX, localZ);
  if (magnitude > 1) {
    localX /= magnitude;
    localZ /= magnitude;
  }

  const cosYaw = Math.cos(intent.lookYaw);
  const sinYaw = Math.sin(intent.lookYaw);
  const worldMoveX = localX * cosYaw + localZ * sinYaw;
  const worldMoveZ = -localX * sinYaw + localZ * cosYaw;

  const jumped = intent.jump && wasGrounded && currentVelocityY <= MAX_JUMP_VERTICAL_VELOCITY;
  const nextVy = jumped ? jumpSpeed : currentVelocityY;

  return {
    velocity: vec3MetersPerSecond(worldMoveX * moveSpeed, nextVy, worldMoveZ * moveSpeed),
    rotation: yawToQuat(intent.lookYaw),
    jumped,
  };
}

export function buildPlayerStepEvents(
  stepTick: Tick,
  jumped: boolean,
  wasGrounded: boolean,
  nowGrounded: boolean,
  preVelocityY: MetersPerSecond,
  collisions: readonly { readonly entityA: EntityId; readonly entityB: EntityId }[],
): SimulationEvent[] {
  const events: SimulationEvent[] = [];
  if (jumped) {
    events.push({ tick: stepTick, type: "jumped", entityId: PLAYER_ENTITY_ID });
  }
  if (!wasGrounded && nowGrounded) {
    events.push({
      tick: stepTick,
      type: "landed",
      entityId: PLAYER_ENTITY_ID,
      impactSpeed: metersPerSecond(Math.max(0, 0 - preVelocityY)),
    });
  }
  for (const pair of collisions) {
    events.push({
      tick: stepTick,
      type: "collided",
      entityA: pair.entityA,
      entityB: pair.entityB,
    });
  }
  return events;
}
