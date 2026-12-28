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
  PLAYER_CAPSULE_HALF_HEIGHT,
  PLAYER_CAPSULE_RADIUS,
  PLAYER_ENTITY_ID,
  type PlayerEntityState,
  type PlayerIntent,
  radians,
  type SimulationEvent,
  type SimulationSnapshot,
  type SimulationStepOutput,
  type Tick,
  tick,
  type Vec3Meters,
  type VisualSpec,
} from "@greyboxed/contracts";
import { sanitizeIntent } from "./input";
import { DeterministicPhysicsWorld } from "./physics-world";
import {
  buildPlayerStepEvents,
  computePlayerKinematics,
  resolvePropSpawnPosition,
} from "./player-kinematics";
import { SeededPrng } from "./prng";
import { initRapier, RAPIER_PHYSICS_RUNTIME } from "./rapier-runtime";

const PLAYER_FOOT_RADIUS = PLAYER_CAPSULE_RADIUS * 0.85;
const PLAYER_FOOT_CAST = PLAYER_CAPSULE_RADIUS - PLAYER_FOOT_RADIUS + 0.08;
const PLAYER_CAPSULE = {
  shape: "capsule",
  halfHeight: PLAYER_CAPSULE_HALF_HEIGHT,
  radius: PLAYER_CAPSULE_RADIUS,
} as const;
const PLAYER_VISUAL: VisualSpec = { ...PLAYER_CAPSULE, colorHex: 0x38bdf8 };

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

interface RegisteredEntity {
  readonly id: EntityId;
  readonly visual: VisualSpec;
  state: EntityState;
}

export class SimulationWorld {
  readonly level: LevelConfig;
  readonly config: GameConfig;
  private readonly physics: DeterministicPhysicsWorld;
  private readonly prng: SeededPrng;
  private readonly dynamicEntities = new Map<EntityId, RegisteredEntity>();
  private playerRecord!: RegisteredEntity;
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
      entities.push({ ...body, id: record.id, visual: record.visual, state: record.state });
    }
    return { tick: this.currentTick, seed: this.config.seed, entities };
  }

  dispose(): void {
    this.dynamicEntities.clear();
    this.physics.dispose();
  }

  private advancePhysicsTick(stepTick: Tick, intent: PlayerIntent): SimulationEvent[] {
    const wasGrounded = this.playerState.grounded;
    const preVy = this.physics.readBody(PLAYER_ENTITY_ID).velocity.y;
    const kinematics = computePlayerKinematics(
      intent,
      this.config.moveSpeed,
      this.config.jumpSpeed,
      wasGrounded,
      preVy,
    );
    this.physics.setRotation(PLAYER_ENTITY_ID, kinematics.rotation);
    this.physics.setLinearVelocity(PLAYER_ENTITY_ID, kinematics.velocity);
    const collisions = this.physics.step();
    const nowGrounded = this.samplePlayerGrounded();
    this.playerState = {
      kind: "player",
      grounded: nowGrounded,
      lookYaw: intent.lookYaw,
      lookPitch: intent.lookPitch,
    };
    this.playerRecord.state = this.playerState;
    return buildPlayerStepEvents(
      stepTick,
      kinematics.jumped,
      wasGrounded,
      nowGrounded,
      preVy,
      collisions,
    );
  }

  private resetWorld(): void {
    this.dynamicEntities.clear();
    this.physics.reset();
    this.prng.reset(this.config.seed);
    this.populateInitialWorld();
  }

  private samplePlayerGrounded(): boolean {
    return this.physics.isFootGrounded(
      PLAYER_ENTITY_ID,
      PLAYER_CAPSULE_HALF_HEIGHT,
      PLAYER_FOOT_RADIUS,
      PLAYER_FOOT_CAST,
    );
  }

  private populateInitialWorld(): void {
    for (const staticObj of this.level.staticObjects) {
      this.physics.spawnBody({ ...staticObj, motion: "fixed" });
    }
    this.physics.spawnBody({
      id: PLAYER_ENTITY_ID,
      motion: "dynamic",
      position: this.level.playerSpawn,
      collider: PLAYER_CAPSULE,
      lockRotations: true,
      frictionless: true,
    });
    this.playerState = {
      kind: "player",
      grounded: this.samplePlayerGrounded(),
      lookYaw: radians(0),
      lookPitch: radians(0),
    };
    this.playerRecord = {
      id: PLAYER_ENTITY_ID,
      visual: PLAYER_VISUAL,
      state: this.playerState,
    };
    this.dynamicEntities.set(PLAYER_ENTITY_ID, this.playerRecord);
    for (const propSpec of this.level.props) {
      this.spawnEntity({ ...propSpec, position: resolvePropSpawnPosition(propSpec, this.prng) });
    }
  }
}
