import {
  ActiveEvents,
  CoefficientCombineRule,
  type Collider,
  ColliderDesc,
  type RigidBody,
  RigidBodyDesc,
  type World,
} from "@dimforge/rapier3d-deterministic-compat";
import {
  DEFAULT_GRAVITY_Y,
  type EntityId,
  type EntitySnapshot,
  type EntityState,
  entityId,
  FIXED_TIMESTEP_SECONDS,
  GROUND_THICKNESS,
  LEVEL_GROUND_HALF_EXTENT,
  meters,
  PLAYER_CAPSULE_HALF_HEIGHT,
  PLAYER_CAPSULE_RADIUS,
  PLAYER_ENTITY_ID,
  type VisualSpec,
  vec3Meters,
  vec3MetersPerSecond,
} from "@greyboxed/contracts";
import { createRapierWorld } from "./physics-helpers";
import { castFootGroundColliderHandle } from "./physics-queries";
import type { SeededPrng } from "./prng";

export const PEER_A_ENTITY_ID: EntityId = PLAYER_ENTITY_ID;
export const PEER_B_ENTITY_ID: EntityId = entityId("player-2");
export const CONTESTED_BALL_ENTITY_ID: EntityId = entityId("contested-ball");

export const ARENA_HALF_EXTENT = 8.5;
const ARENA_WALL_HALF_THICKNESS = 0.5;
const ARENA_WALL_COLLIDER_HALF_HEIGHT = 6.0;
const ARENA_WALL_COLLIDER_CENTER_Y = 5.5;
const ARENA_WALL_SPAN = ARENA_HALF_EXTENT + ARENA_WALL_HALF_THICKNESS;
const BALL_RADIUS = meters(0.55);

const PLAYER_FOOT_RADIUS = PLAYER_CAPSULE_RADIUS * 0.85;
const PLAYER_FOOT_CAST = PLAYER_CAPSULE_RADIUS - PLAYER_FOOT_RADIUS + 0.08;

export const PEER_A_VISUAL: VisualSpec = {
  shape: "capsule",
  halfHeight: PLAYER_CAPSULE_HALF_HEIGHT,
  radius: PLAYER_CAPSULE_RADIUS,
  colorHex: 0x38bdf8,
};

export const PEER_B_VISUAL: VisualSpec = {
  shape: "capsule",
  halfHeight: PLAYER_CAPSULE_HALF_HEIGHT,
  radius: PLAYER_CAPSULE_RADIUS,
  colorHex: 0xfb7185,
};

export const BALL_VISUAL: VisualSpec = {
  shape: "sphere",
  radius: BALL_RADIUS,
  colorHex: 0xfbbf24,
};

export interface RollbackBodyHandles {
  readonly peerABodyHandle: number;
  readonly peerAColliderHandle: number;
  readonly peerBBodyHandle: number;
  readonly peerBColliderHandle: number;
  readonly ballBodyHandle: number;
  readonly ballColliderHandle: number;
}

export interface ArenaRigidBodies {
  readonly peerABody: RigidBody;
  readonly peerACollider: Collider;
  readonly peerBBody: RigidBody;
  readonly peerBCollider: Collider;
  readonly ballBody: RigidBody;
  readonly ballCollider: Collider;
}

const WALL_SPECS = [
  { x: 0, z: -ARENA_HALF_EXTENT, hx: ARENA_WALL_SPAN, hz: ARENA_WALL_HALF_THICKNESS },
  { x: 0, z: ARENA_HALF_EXTENT, hx: ARENA_WALL_SPAN, hz: ARENA_WALL_HALF_THICKNESS },
  { x: -ARENA_HALF_EXTENT, z: 0, hx: ARENA_WALL_HALF_THICKNESS, hz: ARENA_WALL_SPAN },
  { x: ARENA_HALF_EXTENT, z: 0, hx: ARENA_WALL_HALF_THICKNESS, hz: ARENA_WALL_SPAN },
] as const;

function spawnPlayerBody(
  world: World,
  x: number,
  y: number,
  z: number,
): { body: RigidBody; collider: Collider } {
  const body = world.createRigidBody(
    RigidBodyDesc.dynamic().setTranslation(x, y, z).lockRotations(),
  );
  const collider = world.createCollider(
    ColliderDesc.capsule(PLAYER_CAPSULE_HALF_HEIGHT, PLAYER_CAPSULE_RADIUS)
      .setRestitution(0)
      .setFriction(0)
      .setFrictionCombineRule(CoefficientCombineRule.Min)
      .setActiveEvents(ActiveEvents.COLLISION_EVENTS),
    body,
  );
  return { body, collider };
}

export function sampleBallServePosition(prng: SeededPrng): { x: number; y: number; z: number } {
  return {
    x: prng.nextRange(-0.25, 0.25),
    y: 1.5,
    z: prng.nextRange(-0.25, 0.25),
  };
}

export function buildArenaWorld(prng: SeededPrng): { world: World; bodies: ArenaRigidBodies } {
  const world = createRapierWorld(DEFAULT_GRAVITY_Y, FIXED_TIMESTEP_SECONDS);
  const floorBody = world.createRigidBody(
    RigidBodyDesc.fixed().setTranslation(0, 0 - GROUND_THICKNESS / 2, 0),
  );
  world.createCollider(
    ColliderDesc.cuboid(LEVEL_GROUND_HALF_EXTENT, GROUND_THICKNESS / 2, LEVEL_GROUND_HALF_EXTENT)
      .setRestitution(0.2)
      .setFriction(0.5),
    floorBody,
  );
  for (const wall of WALL_SPECS) {
    const wallBody = world.createRigidBody(
      RigidBodyDesc.fixed().setTranslation(wall.x, ARENA_WALL_COLLIDER_CENTER_Y, wall.z),
    );
    world.createCollider(
      ColliderDesc.cuboid(wall.hx, ARENA_WALL_COLLIDER_HALF_HEIGHT, wall.hz)
        .setRestitution(0.7)
        .setFriction(0.1),
      wallBody,
    );
  }
  const peerA = spawnPlayerBody(world, -2.5, 1, 0);
  const peerB = spawnPlayerBody(world, 2.5, 1, 0);
  const serve = sampleBallServePosition(prng);
  const ballBody = world.createRigidBody(
    RigidBodyDesc.dynamic().setTranslation(serve.x, serve.y, serve.z).setLinearDamping(0.25),
  );
  const ballCollider = world.createCollider(
    ColliderDesc.ball(BALL_RADIUS)
      .setRestitution(0.75)
      .setFriction(0.3)
      .setDensity(0.6)
      .setActiveEvents(ActiveEvents.COLLISION_EVENTS),
    ballBody,
  );
  return {
    world,
    bodies: {
      peerABody: peerA.body,
      peerACollider: peerA.collider,
      peerBBody: peerB.body,
      peerBCollider: peerB.collider,
      ballBody,
      ballCollider,
    },
  };
}

function requireBodyHandle(world: World, expectedHandle: number, label: string): RigidBody {
  const body: RigidBody | null | undefined = world.bodies.get(expectedHandle);
  if (!body || body.handle !== expectedHandle) {
    throw new Error(`Rollback body handle mismatch for ${label}: expected ${expectedHandle}`);
  }
  return body;
}

function requireColliderHandle(world: World, expectedHandle: number, label: string): Collider {
  const collider: Collider | null | undefined = world.colliders.get(expectedHandle);
  if (!collider || collider.handle !== expectedHandle) {
    throw new Error(`Rollback collider handle mismatch for ${label}: expected ${expectedHandle}`);
  }
  return collider;
}

export function verifyAndBindHandles(world: World, handles: RollbackBodyHandles): ArenaRigidBodies {
  return {
    peerABody: requireBodyHandle(world, handles.peerABodyHandle, "peerA"),
    peerACollider: requireColliderHandle(world, handles.peerAColliderHandle, "peerA"),
    peerBBody: requireBodyHandle(world, handles.peerBBodyHandle, "peerB"),
    peerBCollider: requireColliderHandle(world, handles.peerBColliderHandle, "peerB"),
    ballBody: requireBodyHandle(world, handles.ballBodyHandle, "ball"),
    ballCollider: requireColliderHandle(world, handles.ballColliderHandle, "ball"),
  };
}

export function extractHandles(bodies: ArenaRigidBodies): RollbackBodyHandles {
  return {
    peerABodyHandle: bodies.peerABody.handle,
    peerAColliderHandle: bodies.peerACollider.handle,
    peerBBodyHandle: bodies.peerBBody.handle,
    peerBColliderHandle: bodies.peerBCollider.handle,
    ballBodyHandle: bodies.ballBody.handle,
    ballColliderHandle: bodies.ballCollider.handle,
  };
}

export function sampleArenaPlayerGrounded(
  world: World,
  body: RigidBody,
  collider: Collider,
): boolean {
  return (
    castFootGroundColliderHandle(
      world,
      { body, collider },
      PLAYER_CAPSULE_HALF_HEIGHT,
      PLAYER_FOOT_RADIUS,
      PLAYER_FOOT_CAST,
    ) !== null
  );
}

export function readEntitySnapshot(
  id: EntityId,
  body: RigidBody,
  visual: VisualSpec,
  state: EntityState,
): EntitySnapshot {
  const pos = body.translation();
  const vel = body.linvel();
  const rot = body.rotation();
  return {
    id,
    position: vec3Meters(pos.x, pos.y, pos.z),
    velocity: vec3MetersPerSecond(vel.x, vel.y, vel.z),
    rotation: { x: rot.x, y: rot.y, z: rot.z, w: rot.w },
    visual,
    state,
  };
}
