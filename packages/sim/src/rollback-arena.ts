import { EventQueue, World } from "@dimforge/rapier3d-deterministic-compat";
import {
  DEFAULT_SEED,
  type EntityId,
  INITIAL_TICK,
  type PlayerEntityState,
  type PlayerIntent,
  type Seed,
  type SimulationEvent,
  type SimulationSnapshot,
  type SimulationStepOutput,
  seed,
  type Tick,
  tick,
} from "@greyboxed/contracts";
import { sanitizeIntent } from "./input";
import { drainStepEvents } from "./physics-helpers";
import { SeededPrng } from "./prng";
import { initRapier } from "./rapier-runtime";
import {
  type ArenaRigidBodies,
  BALL_VISUAL,
  buildArenaWorld,
  CONTESTED_BALL_ENTITY_ID,
  extractHandles,
  PEER_A_ENTITY_ID,
  PEER_A_VISUAL,
  PEER_B_ENTITY_ID,
  PEER_B_VISUAL,
  type RollbackBodyHandles,
  readEntitySnapshot,
  verifyAndBindHandles,
} from "./rollback-arena-helpers";
import {
  applyPeerIntent,
  buildColliderOwnerMap,
  createPeerState,
  finalizePeerTick,
  serveResetBodies,
} from "./rollback-arena-step";

export { CONTESTED_BALL_ENTITY_ID, PEER_A_ENTITY_ID, PEER_B_ENTITY_ID };

const EMPTY_SENSOR_OWNERS: ReadonlyMap<number, EntityId> = new Map();

export interface PeerPairInputFrame {
  readonly tick: Tick;
  readonly peerA: PlayerIntent;
  readonly peerB: PlayerIntent;
}

export interface RollbackBinaryState {
  readonly tick: Tick;
  readonly prngState: number;
  readonly rapierBytes: Uint8Array;
  readonly handles: RollbackBodyHandles;
  readonly peerAState: PlayerEntityState;
  readonly peerBState: PlayerEntityState;
}

export interface RollbackArenaOptions {
  readonly seed?: number;
}

export class RollbackArenaWorld {
  readonly seed: Seed;
  private readonly prng: SeededPrng;
  private world: World;
  private eventQueue: EventQueue;
  private bodies: ArenaRigidBodies;
  private colliderOwners: Map<number, EntityId>;
  private peerAState: PlayerEntityState;
  private peerBState: PlayerEntityState;
  private currentTick: Tick = INITIAL_TICK;
  private disposed = false;

  private constructor(initialSeed: Seed) {
    this.seed = initialSeed;
    this.prng = new SeededPrng(initialSeed);
    const built = buildArenaWorld(this.prng);
    this.world = built.world;
    this.bodies = built.bodies;
    this.eventQueue = new EventQueue(true);
    this.colliderOwners = buildColliderOwnerMap(this.bodies);
    this.peerAState = createPeerState(
      this.world,
      this.bodies.peerABody,
      this.bodies.peerACollider,
      true,
    );
    this.peerBState = createPeerState(
      this.world,
      this.bodies.peerBBody,
      this.bodies.peerBCollider,
      true,
    );
  }

  static async create(options: RollbackArenaOptions = {}): Promise<RollbackArenaWorld> {
    await initRapier();
    const resolvedSeed = options.seed !== undefined ? seed(options.seed) : DEFAULT_SEED;
    return new RollbackArenaWorld(resolvedSeed);
  }

  get tick(): Tick {
    return this.currentTick;
  }

  stepPair(frame: PeerPairInputFrame): SimulationStepOutput {
    this.assertAlive();
    if (frame.tick !== this.currentTick) {
      throw new RangeError(
        `PeerPairInputFrame tick mismatch: expected ${String(this.currentTick)}, received ${String(frame.tick)}`,
      );
    }

    const stepTick = this.currentTick;
    const intentA = sanitizeIntent(frame.peerA);
    const intentB = sanitizeIntent(frame.peerB);
    if (intentA.reset || intentB.reset) {
      serveResetBodies(this.bodies, this.prng);
      this.peerAState = createPeerState(
        this.world,
        this.bodies.peerABody,
        this.bodies.peerACollider,
        false,
      );
      this.peerBState = createPeerState(
        this.world,
        this.bodies.peerBBody,
        this.bodies.peerBCollider,
        false,
      );
      this.currentTick = tick(stepTick + 1);
      return { snapshot: this.getSnapshot(), events: [{ tick: stepTick, type: "world_reset" }] };
    }

    const events: SimulationEvent[] = [];
    const preA = applyPeerIntent(this.bodies.peerABody, this.peerAState, intentA);
    const preB = applyPeerIntent(this.bodies.peerBBody, this.peerBState, intentB);
    this.world.step(this.eventQueue);
    const { collisions } = drainStepEvents(
      this.eventQueue,
      this.colliderOwners,
      EMPTY_SENSOR_OWNERS,
    );

    this.peerAState = finalizePeerTick(
      this.world,
      stepTick,
      PEER_A_ENTITY_ID,
      this.bodies.peerABody,
      this.bodies.peerACollider,
      intentA,
      preA,
      events,
    );
    this.peerBState = finalizePeerTick(
      this.world,
      stepTick,
      PEER_B_ENTITY_ID,
      this.bodies.peerBBody,
      this.bodies.peerBCollider,
      intentB,
      preB,
      events,
    );
    for (const pair of collisions) {
      events.push({
        tick: stepTick,
        type: "collided",
        entityA: pair.entityA,
        entityB: pair.entityB,
      });
    }

    this.currentTick = tick(stepTick + 1);
    return { snapshot: this.getSnapshot(), events };
  }

  takeBinaryState(): RollbackBinaryState {
    this.assertAlive();
    return {
      tick: this.currentTick,
      prngState: this.prng.stateCursor,
      rapierBytes: this.world.takeSnapshot(),
      handles: extractHandles(this.bodies),
      peerAState: { ...this.peerAState },
      peerBState: { ...this.peerBState },
    };
  }

  restoreBinaryState(state: RollbackBinaryState): void {
    this.assertAlive();
    const restoredCandidate: World | null | undefined = World.restoreSnapshot(state.rapierBytes);
    if (restoredCandidate === null || restoredCandidate === undefined) {
      throw new Error("Failed to restore Rapier snapshot: corrupt or invalid bytes");
    }

    let boundBodies: ArenaRigidBodies;
    try {
      boundBodies = verifyAndBindHandles(restoredCandidate, state.handles);
    } catch (error) {
      restoredCandidate.free();
      throw error;
    }

    this.eventQueue.free();
    this.world.free();
    this.world = restoredCandidate;
    this.bodies = boundBodies;
    this.eventQueue = new EventQueue(true);
    this.colliderOwners = buildColliderOwnerMap(this.bodies);
    this.prng.restoreStateCursor(state.prngState);
    this.peerAState = { ...state.peerAState };
    this.peerBState = { ...state.peerBState };
    this.currentTick = state.tick;
  }

  getSnapshot(): SimulationSnapshot {
    this.assertAlive();
    return {
      tick: this.currentTick,
      seed: this.seed,
      entities: [
        readEntitySnapshot(PEER_A_ENTITY_ID, this.bodies.peerABody, PEER_A_VISUAL, this.peerAState),
        readEntitySnapshot(PEER_B_ENTITY_ID, this.bodies.peerBBody, PEER_B_VISUAL, this.peerBState),
        readEntitySnapshot(CONTESTED_BALL_ENTITY_ID, this.bodies.ballBody, BALL_VISUAL, {
          kind: "prop",
        }),
      ],
    };
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.eventQueue.free();
    this.world.free();
  }

  private assertAlive(): void {
    if (this.disposed) {
      throw new Error("RollbackArenaWorld has been disposed");
    }
  }
}
