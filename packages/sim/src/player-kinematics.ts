import {
  type EntityId,
  type LevelConfig,
  type LevelPropSpawn,
  type MetersPerSecond,
  metersPerSecond,
  PLAYER_CAPSULE_HALF_HEIGHT,
  PLAYER_CAPSULE_RADIUS,
  PLAYER_ENTITY_ID,
  type PlayerEntityState,
  type PlayerIntent,
  type Quat,
  radians,
  type SimulationEvent,
  type Tick,
  type Vec3Meters,
  type Vec3MetersPerSecond,
  type VisualSpec,
  vec3Meters,
  vec3MetersPerSecond,
  yawToQuat,
} from "@greyboxed/contracts";
import type { RegisteredEntityRecord } from "./checkpoint";
import type { LevelMechanisms } from "./kinematics-and-triggers";
import type { DeterministicPhysicsWorld } from "./physics-world";
import { resolvePlayerInteraction } from "./player-interaction";
import type { SeededPrng } from "./prng";

const PLAYER_FOOT_RADIUS = PLAYER_CAPSULE_RADIUS * 0.85;
const PLAYER_FOOT_CAST = PLAYER_CAPSULE_RADIUS - PLAYER_FOOT_RADIUS + 0.08;
const PLAYER_CAPSULE = {
  shape: "capsule",
  halfHeight: PLAYER_CAPSULE_HALF_HEIGHT,
  radius: PLAYER_CAPSULE_RADIUS,
} as const;
const PLAYER_VISUAL: VisualSpec = { ...PLAYER_CAPSULE, colorHex: 0x38bdf8 };

const MAX_JUMP_VERTICAL_VELOCITY = 0.1;

export function samplePlayerGroundEntity(physics: DeterministicPhysicsWorld): EntityId | undefined {
  return physics.findGroundEntity(
    PLAYER_ENTITY_ID,
    PLAYER_CAPSULE_HALF_HEIGHT,
    PLAYER_FOOT_RADIUS,
    PLAYER_FOOT_CAST,
  );
}

export function populateInitialLevel(
  physics: DeterministicPhysicsWorld,
  mechanisms: LevelMechanisms,
  level: LevelConfig,
  prng: SeededPrng,
): {
  entities: Map<EntityId, RegisteredEntityRecord>;
  playerRecord: RegisteredEntityRecord;
  playerState: PlayerEntityState;
  groundEntityId: EntityId | undefined;
} {
  const entities = new Map<EntityId, RegisteredEntityRecord>();
  for (const staticObj of level.staticObjects) {
    physics.spawnBody({ ...staticObj, motion: "fixed" });
  }
  mechanisms.populate(level, physics, (id, visual) => {
    entities.set(id, { id, visual, state: { kind: "kinematic_platform" } });
  });
  physics.spawnBody({
    id: PLAYER_ENTITY_ID,
    motion: "dynamic",
    position: level.playerSpawn,
    collider: PLAYER_CAPSULE,
    lockRotations: true,
    frictionless: true,
  });
  const groundEntityId = samplePlayerGroundEntity(physics);
  const playerState: PlayerEntityState = {
    kind: "player",
    grounded: groundEntityId !== undefined,
    lookYaw: radians(0),
    lookPitch: radians(0),
  };
  const playerRecord: RegisteredEntityRecord = {
    id: PLAYER_ENTITY_ID,
    visual: PLAYER_VISUAL,
    state: playerState,
  };
  entities.set(PLAYER_ENTITY_ID, playerRecord);
  for (const propSpec of level.props) {
    const position = resolvePropSpawnPosition(propSpec, prng);
    physics.spawnBody({ ...propSpec, position, motion: "dynamic" });
    entities.set(propSpec.id, {
      id: propSpec.id,
      visual: propSpec.visual,
      state: { kind: "prop" },
    });
  }
  return { entities, playerRecord, playerState, groundEntityId };
}

function resolvePropSpawnPosition(propSpec: LevelPropSpawn, prng: SeededPrng): Vec3Meters {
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

interface StepTickParams {
  readonly physics: DeterministicPhysicsWorld;
  readonly mechanisms: LevelMechanisms;
  readonly level: LevelConfig;
  readonly stepTick: Tick;
  readonly dt: Parameters<LevelMechanisms["advancePlatforms"]>[2];
  readonly intent: PlayerIntent;
  readonly moveSpeed: MetersPerSecond;
  readonly jumpSpeed: MetersPerSecond;
  readonly wasGrounded: boolean;
  readonly groundEntityId: EntityId | undefined;
}

export function stepPlayerAndMechanisms(params: StepTickParams): {
  readonly groundEntityId: EntityId | undefined;
  readonly playerState: PlayerEntityState;
  readonly events: SimulationEvent[];
} {
  const { physics, mechanisms, level, stepTick, dt, intent, wasGrounded } = params;
  mechanisms.advancePlatforms(level.kinematicPlatforms, stepTick, dt, physics);
  const preVy = physics.readBody(PLAYER_ENTITY_ID).velocity.y;
  const kin = computePlayerKinematics(
    intent,
    params.moveSpeed,
    params.jumpSpeed,
    wasGrounded,
    preVy,
  );
  physics.setRotation(PLAYER_ENTITY_ID, kin.rotation);
  const vel = mechanisms.applyPlatformCarry(params.groundEntityId, kin.velocity);
  physics.setLinearVelocity(PLAYER_ENTITY_ID, vel);
  const { collisions, sensorEvents } = physics.step();
  const interacted = resolvePlayerInteraction(stepTick, intent, physics);
  const triggerEvents = mechanisms.processSensorEvents(
    stepTick,
    sensorEvents,
    level.playerSpawn,
    physics,
  );
  const groundEntityId = samplePlayerGroundEntity(physics);
  const nowGrounded = groundEntityId !== undefined;
  const playerState: PlayerEntityState = {
    kind: "player",
    grounded: nowGrounded,
    lookYaw: intent.lookYaw,
    lookPitch: intent.lookPitch,
  };
  const events = [
    ...buildPlayerStepEvents(stepTick, kin.jumped, wasGrounded, nowGrounded, preVy, collisions),
    ...triggerEvents,
  ];
  if (interacted !== null) {
    events.push(interacted);
  }
  return { groundEntityId, playerState, events };
}

function buildPlayerStepEvents(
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
