import {
  type ColliderShapeSpec,
  DEFAULT_GAME_CONFIG,
  DEFAULT_LEVEL_CONFIG,
  type EntityId,
  type EntitySnapshot,
  type EntityState,
  type GameConfig,
  type GameConfigInput,
  GameConfigSchema,
  INITIAL_TICK,
  type InputFrame,
  type LevelConfig,
  type LevelConfigInput,
  LevelConfigSchema,
  type PhysicsRuntimeIdentity,
  PLAYER_ENTITY_ID,
  type PlayerEntityState,
  type PlayerIntent,
  type SimulationCheckpoint,
  type SimulationCheckpointInput,
  SimulationCheckpointSchema,
  type SimulationEvent,
  type SimulationSnapshot,
  type SimulationStepOutput,
  type Tick,
  tick,
  type Vec3Meters,
  type VisualSpec,
} from "@greyboxed/contracts";
import {
  buildEntityRegistryFromCheckpoint,
  createSimulationCheckpoint,
  decodeAndValidateCheckpoint,
  type RegisteredEntityRecord,
} from "./checkpoint";
import { sanitizeIntent } from "./input";
import { LevelMechanisms } from "./kinematics-and-triggers";
import { DeterministicPhysicsWorld } from "./physics-world";
import {
  buildPlayerStepEvents,
  computePlayerKinematics,
  populateInitialLevel,
  samplePlayerGroundEntity,
} from "./player-kinematics";
import { SeededPrng } from "./prng";
import { initRapier, RAPIER_PHYSICS_RUNTIME } from "./rapier-runtime";

export interface SimulationOptions {
  readonly seed?: number;
  readonly level?: Partial<LevelConfigInput>;
  readonly config?: Partial<GameConfigInput>;
}

export interface SpawnEntitySpec {
  readonly id: EntityId;
  readonly position: Vec3Meters;
  readonly collider: ColliderShapeSpec;
  readonly visual: VisualSpec;
  readonly state?: EntityState;
}

export class SimulationWorld {
  readonly level: LevelConfig;
  readonly config: GameConfig;
  private readonly physics: DeterministicPhysicsWorld;
  private readonly prng: SeededPrng;
  private dynamicEntities = new Map<EntityId, RegisteredEntityRecord>();
  private readonly mechanisms = new LevelMechanisms();
  private groundEntityId: EntityId | undefined;
  private playerRecord!: RegisteredEntityRecord;
  private playerState!: PlayerEntityState;
  private currentTick: Tick = INITIAL_TICK;

  private constructor(level: LevelConfig, config: GameConfig) {
    this.level = level;
    this.config = config;
    this.physics = new DeterministicPhysicsWorld(level.gravityY, config.fixedTimestepSeconds);
    this.prng = new SeededPrng(config.seed);
    this.populateInitialWorld();
  }

  static async create(options: SimulationOptions = {}): Promise<SimulationWorld> {
    await initRapier();
    const level = LevelConfigSchema.parse({ ...DEFAULT_LEVEL_CONFIG, ...options.level });
    const config = GameConfigSchema.parse({
      ...DEFAULT_GAME_CONFIG,
      ...options.config,
      seed: options.seed ?? options.config?.seed ?? DEFAULT_GAME_CONFIG.seed,
    });
    return new SimulationWorld(level, config);
  }

  static async fromCheckpoint(
    rawCheckpoint: SimulationCheckpointInput,
    options: Omit<SimulationOptions, "seed"> = {},
  ): Promise<SimulationWorld> {
    const checkpoint = SimulationCheckpointSchema.parse(rawCheckpoint);
    const world = await SimulationWorld.create({ ...options, seed: checkpoint.seed });
    try {
      world.restoreCheckpoint(checkpoint);
      return world;
    } catch (error) {
      world.dispose();
      throw error;
    }
  }

  get tick(): Tick {
    return this.currentTick;
  }

  get physicsRuntime(): PhysicsRuntimeIdentity {
    return RAPIER_PHYSICS_RUNTIME;
  }

  get entityCount(): number {
    return this.dynamicEntities.size;
  }

  spawnEntity(spec: SpawnEntitySpec): void {
    this.physics.spawnBody({ ...spec, motion: "dynamic" });
    this.dynamicEntities.set(spec.id, {
      id: spec.id,
      visual: spec.visual,
      state: spec.state ?? { kind: "prop" },
    });
  }

  despawnEntity(id: EntityId): boolean {
    if (id === PLAYER_ENTITY_ID || !this.dynamicEntities.delete(id)) {
      return false;
    }
    return this.physics.removeBody(id);
  }

  step(frame: InputFrame): SimulationStepOutput {
    if (frame.tick !== this.currentTick) {
      throw new RangeError(
        `InputFrame tick mismatch: expected ${String(this.currentTick)}, received ${String(frame.tick)}`,
      );
    }
    const stepTick = this.currentTick;
    const intent = sanitizeIntent(frame.intent);
    if (intent.reset) {
      this.resetWorld();
      this.currentTick = tick(stepTick + 1);
      return { snapshot: this.getSnapshot(), events: [{ tick: stepTick, type: "world_reset" }] };
    }
    const events = this.advancePhysicsTick(stepTick, intent);
    this.currentTick = tick(stepTick + 1);
    return { snapshot: this.getSnapshot(), events };
  }

  getSnapshot(): SimulationSnapshot {
    const entities: EntitySnapshot[] = [];
    for (const record of this.dynamicEntities.values()) {
      const body = this.physics.readBody(record.id);
      const velocity = this.mechanisms.velocityFor(record.id) ?? body.velocity;
      entities.push({
        ...body,
        velocity,
        id: record.id,
        visual: record.visual,
        state: record.state,
      });
    }
    return { tick: this.currentTick, seed: this.config.seed, entities };
  }

  takeCheckpoint(): SimulationCheckpoint {
    const snap = this.physics.takePhysicsSnapshot();
    return createSimulationCheckpoint({
      tick: this.currentTick,
      seed: this.config.seed,
      prngState: this.prng.stateCursor,
      levelId: this.level.id,
      tickRate: this.config.tickRate,
      physicsRuntime: this.physicsRuntime,
      rapierBytes: snap.bytes,
      fixedBodies: snap.fixedHandles,
      records: this.dynamicEntities.values(),
      dynamicHandles: snap.dynamicHandles,
    });
  }

  restoreCheckpoint(rawCheckpoint: SimulationCheckpointInput): void {
    const decoded = decodeAndValidateCheckpoint(
      rawCheckpoint,
      this.level,
      this.config,
      this.physicsRuntime,
    );
    const registry = buildEntityRegistryFromCheckpoint(decoded.checkpoint.entities);
    this.physics.restorePhysicsSnapshot(
      decoded.rapierBytes,
      decoded.fixedHandles,
      decoded.dynamicHandles,
    );
    this.dynamicEntities = registry.entities;
    this.playerRecord = registry.playerRecord;
    this.playerState = registry.playerState;
    this.groundEntityId = samplePlayerGroundEntity(this.physics);
    this.prng.restoreStateCursor(decoded.checkpoint.prngState);
    this.currentTick = decoded.checkpoint.tick;
  }

  dispose(): void {
    this.dynamicEntities.clear();
    this.mechanisms.clear();
    this.physics.dispose();
  }

  private advancePhysicsTick(stepTick: Tick, intent: PlayerIntent): SimulationEvent[] {
    const dt = this.config.fixedTimestepSeconds;
    this.mechanisms.advancePlatforms(this.level.kinematicPlatforms, stepTick, dt, this.physics);
    const wasGrounded = this.playerState.grounded;
    const preVy = this.physics.readBody(PLAYER_ENTITY_ID).velocity.y;
    const kin = computePlayerKinematics(
      intent,
      this.config.moveSpeed,
      this.config.jumpSpeed,
      wasGrounded,
      preVy,
    );
    this.physics.setRotation(PLAYER_ENTITY_ID, kin.rotation);
    const vel = this.mechanisms.applyPlatformCarry(this.groundEntityId, kin.velocity);
    this.physics.setLinearVelocity(PLAYER_ENTITY_ID, vel);
    const { collisions, sensorEvents } = this.physics.step();
    const triggerEvents = this.mechanisms.processSensorEvents(
      stepTick,
      sensorEvents,
      this.level.playerSpawn,
      this.physics,
    );
    this.groundEntityId = samplePlayerGroundEntity(this.physics);
    const nowGrounded = this.groundEntityId !== undefined;
    this.playerState = {
      kind: "player",
      grounded: nowGrounded,
      lookYaw: intent.lookYaw,
      lookPitch: intent.lookPitch,
    };
    this.playerRecord.state = this.playerState;
    return [
      ...buildPlayerStepEvents(stepTick, kin.jumped, wasGrounded, nowGrounded, preVy, collisions),
      ...triggerEvents,
    ];
  }

  private resetWorld(): void {
    this.dynamicEntities.clear();
    this.mechanisms.clear();
    this.groundEntityId = undefined;
    this.physics.reset();
    this.prng.reset(this.config.seed);
    this.populateInitialWorld();
  }

  private populateInitialWorld(): void {
    const initial = populateInitialLevel(this.physics, this.level, this.prng);
    this.mechanisms.populate(this.level, this.physics, (id, visual) => {
      initial.entities.set(id, { id, visual, state: { kind: "kinematic_platform" } });
    });
    this.dynamicEntities = initial.entities;
    this.playerRecord = initial.playerRecord;
    this.groundEntityId = samplePlayerGroundEntity(this.physics);
    this.playerState = { ...initial.playerState, grounded: this.groundEntityId !== undefined };
    this.playerRecord.state = this.playerState;
  }
}
