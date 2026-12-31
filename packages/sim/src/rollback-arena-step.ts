import type { World } from "@dimforge/rapier3d-deterministic-compat";
import {
  type EntityId,
  IDENTITY_QUAT,
  type MetersPerSecond,
  metersPerSecond,
  PLAYER_JUMP_SPEED,
  PLAYER_MOVE_SPEED,
  type PlayerEntityState,
  type PlayerIntent,
  radians,
  type SimulationEvent,
  type Tick,
} from "@greyboxed/contracts";
import { computePlayerKinematics } from "./player-kinematics";
import type { SeededPrng } from "./prng";
import {
  type ArenaRigidBodies,
  CONTESTED_BALL_ENTITY_ID,
  PEER_A_ENTITY_ID,
  PEER_B_ENTITY_ID,
  sampleArenaPlayerGrounded,
  sampleBallServePosition,
} from "./rollback-arena-helpers";

interface PeerPreStep {
  readonly wasGrounded: boolean;
  readonly preVy: MetersPerSecond;
  readonly jumped: boolean;
}

export function createPeerState(
  world: World,
  body: ArenaRigidBodies["peerABody"],
  collider: ArenaRigidBodies["peerACollider"],
  sample: boolean,
): PlayerEntityState {
  const grounded = sample ? sampleArenaPlayerGrounded(world, body, collider) : false;
  return { kind: "player", grounded, lookYaw: radians(0), lookPitch: radians(0) };
}

export function applyPeerIntent(
  body: ArenaRigidBodies["peerABody"],
  state: PlayerEntityState,
  intent: PlayerIntent,
): PeerPreStep {
  const preVy = metersPerSecond(body.linvel().y);
  const kin = computePlayerKinematics(
    intent,
    PLAYER_MOVE_SPEED,
    PLAYER_JUMP_SPEED,
    state.grounded,
    preVy,
  );
  body.setRotation(kin.rotation, true);
  body.setLinvel(kin.velocity, true);
  return { wasGrounded: state.grounded, preVy, jumped: kin.jumped };
}

export function finalizePeerTick(
  world: World,
  stepTick: Tick,
  entityId: EntityId,
  body: ArenaRigidBodies["peerABody"],
  collider: ArenaRigidBodies["peerACollider"],
  intent: PlayerIntent,
  pre: PeerPreStep,
  events: SimulationEvent[],
): PlayerEntityState {
  const nowGrounded = sampleArenaPlayerGrounded(world, body, collider);
  if (pre.jumped) {
    events.push({ tick: stepTick, type: "jumped", entityId });
  }
  if (!pre.wasGrounded && nowGrounded) {
    events.push({
      tick: stepTick,
      type: "landed",
      entityId,
      impactSpeed: metersPerSecond(Math.max(0, 0 - pre.preVy)),
    });
  }
  return {
    kind: "player",
    grounded: nowGrounded,
    lookYaw: intent.lookYaw,
    lookPitch: intent.lookPitch,
  };
}

export function buildColliderOwnerMap(bodies: ArenaRigidBodies): Map<number, EntityId> {
  return new Map<number, EntityId>([
    [bodies.peerACollider.handle, PEER_A_ENTITY_ID],
    [bodies.peerBCollider.handle, PEER_B_ENTITY_ID],
    [bodies.ballCollider.handle, CONTESTED_BALL_ENTITY_ID],
  ]);
}

function resetPlayerBody(body: ArenaRigidBodies["peerABody"], x: number): void {
  body.setTranslation({ x, y: 1, z: 0 }, true);
  body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  body.setRotation(IDENTITY_QUAT, true);
}

export function serveResetBodies(bodies: ArenaRigidBodies, prng: SeededPrng): void {
  resetPlayerBody(bodies.peerABody, -2.5);
  resetPlayerBody(bodies.peerBBody, 2.5);
  bodies.ballBody.setTranslation(sampleBallServePosition(prng), true);
  bodies.ballBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
  bodies.ballBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
}
