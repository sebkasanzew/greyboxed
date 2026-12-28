import {
  type CreatePhysicsPort,
  DEFAULT_GAME_CONFIG,
  DEFAULT_LEVEL_CONFIG,
  type EntitySnapshot,
  type GameConfig,
  type GameConfigInput,
  GameConfigSchema,
  GROUND_ENTITY_ID,
  GROUND_THICKNESS,
  INITIAL_TICK,
  type InputFrame,
  LANDMARK_PROP_ENTITY_ID,
  type LevelConfig,
  type LevelConfigInput,
  LevelConfigSchema,
  meters,
  type PhysicsAdapterIdentity,
  type PhysicsPort,
  PLAYER_ENTITY_ID,
  PLAYER_HALF_EXTENT,
  type SimulationSnapshot,
  type Tick,
  tick,
  vec3Meters,
  vec3MetersPerSecond,
} from "@greyboxed/contracts";
import { sanitizeIntent } from "./input";
import { SeededPrng } from "./prng";

const GROUND_RAY_EXTRA = 0.08;
const MAX_JUMP_VERTICAL_VELOCITY = 0.1;

export interface SimulationOptions {
  readonly seed?: number;
  readonly level?: Partial<LevelConfigInput>;
  readonly config?: Partial<GameConfigInput>;
}

export class SimulationWorld {
  readonly level: LevelConfig;
  readonly config: GameConfig;
  private readonly physics: PhysicsPort;
  private readonly prng: SeededPrng;
  private currentTick: Tick = INITIAL_TICK;

  private constructor(level: LevelConfig, config: GameConfig, physics: PhysicsPort) {
    this.level = level;
    this.config = config;
    this.physics = physics;
    this.prng = new SeededPrng(config.seed);
    this.spawnInitialEntities();
  }

  static async create(
    createPhysics: CreatePhysicsPort,
    options: SimulationOptions = {},
  ): Promise<SimulationWorld> {
    const level = LevelConfigSchema.parse({
      ...DEFAULT_LEVEL_CONFIG,
      ...options.level,
    });
    const config = GameConfigSchema.parse({
      ...DEFAULT_GAME_CONFIG,
      ...options.config,
      seed: options.seed ?? options.config?.seed ?? DEFAULT_GAME_CONFIG.seed,
    });
    const physics = await createPhysics({
      gravityY: level.gravityY,
      timestep: config.fixedTimestepSeconds,
    });
    return new SimulationWorld(level, config, physics);
  }

  get tick(): Tick {
    return this.currentTick;
  }

  get physicsAdapter(): PhysicsAdapterIdentity {
    return this.physics.adapter;
  }

  step(frame: InputFrame): void {
    if (frame.tick !== this.currentTick) {
      throw new RangeError(
        `InputFrame tick mismatch: expected ${String(this.currentTick)}, received ${String(frame.tick)}`,
      );
    }

    const intent = sanitizeIntent(frame.intent);
    if (intent.reset) {
      this.resetWorld();
      this.currentTick = tick(this.currentTick + 1);
      return;
    }

    let moveX = intent.moveX;
    let moveZ = intent.moveZ;
    const magnitude = Math.hypot(moveX, moveZ);
    if (magnitude > 1) {
      moveX /= magnitude;
      moveZ /= magnitude;
    }

    const playerState = this.physics.readBody(PLAYER_ENTITY_ID);
    const probeDistance = meters(PLAYER_HALF_EXTENT + GROUND_RAY_EXTRA);
    const grounded = this.physics.isGrounded(PLAYER_ENTITY_ID, probeDistance);
    const shouldJump =
      intent.jump && grounded && playerState.velocity.y <= MAX_JUMP_VERTICAL_VELOCITY;
    const nextVy = shouldJump ? this.config.jumpSpeed : playerState.velocity.y;

    this.physics.setLinearVelocity(
      PLAYER_ENTITY_ID,
      vec3MetersPerSecond(moveX * this.config.moveSpeed, nextVy, moveZ * this.config.moveSpeed),
    );

    this.physics.step();
    this.currentTick = tick(this.currentTick + 1);
  }

  private resetWorld(): void {
    this.physics.reset();
    this.prng.reset(this.config.seed);
    this.spawnInitialEntities();
  }

  getSnapshot(): SimulationSnapshot {
    const playerBody = this.physics.readBody(PLAYER_ENTITY_ID);
    const propBody = this.physics.readBody(LANDMARK_PROP_ENTITY_ID);
    const probeDistance = meters(PLAYER_HALF_EXTENT + GROUND_RAY_EXTRA);

    const entities: readonly EntitySnapshot[] = [
      {
        kind: "player",
        id: PLAYER_ENTITY_ID,
        position: playerBody.position,
        velocity: playerBody.velocity,
        rotation: playerBody.rotation,
        halfExtent: PLAYER_HALF_EXTENT,
        grounded: this.physics.isGrounded(PLAYER_ENTITY_ID, probeDistance),
      },
      {
        kind: "prop",
        id: LANDMARK_PROP_ENTITY_ID,
        position: propBody.position,
        velocity: propBody.velocity,
        rotation: propBody.rotation,
        halfExtent: this.level.propHalfExtent,
      },
    ];

    return {
      tick: this.currentTick,
      seed: this.config.seed,
      entities,
    };
  }

  dispose(): void {
    this.physics.dispose();
  }

  private drawLandmarkCoordinates(): { readonly x: number; readonly z: number } {
    return {
      x: this.prng.nextRange(-7, -3),
      z: this.prng.nextRange(-6, -2),
    };
  }

  private spawnInitialEntities(): void {
    this.physics.spawnBody({
      id: GROUND_ENTITY_ID,
      motion: "fixed",
      position: vec3Meters(0, -(GROUND_THICKNESS / 2), 0),
      halfExtents: vec3Meters(
        this.level.groundHalfExtent,
        GROUND_THICKNESS / 2,
        this.level.groundHalfExtent,
      ),
    });

    this.physics.spawnBody({
      id: PLAYER_ENTITY_ID,
      motion: "dynamic",
      position: vec3Meters(0, this.level.spawnHeight, 0),
      halfExtents: vec3Meters(PLAYER_HALF_EXTENT, PLAYER_HALF_EXTENT, PLAYER_HALF_EXTENT),
      lockRotations: true,
      frictionless: true,
    });

    const landmark = this.drawLandmarkCoordinates();
    const propHalf = this.level.propHalfExtent;
    this.physics.spawnBody({
      id: LANDMARK_PROP_ENTITY_ID,
      motion: "dynamic",
      position: vec3Meters(landmark.x, propHalf, landmark.z),
      halfExtents: vec3Meters(propHalf, propHalf, propHalf),
    });
  }
}
