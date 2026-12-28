import {
  type CreatePhysicsPort,
  DEFAULT_GAME_CONFIG,
  DEFAULT_LEVEL_CONFIG,
  type EntitySnapshot,
  FIXED_TIMESTEP_SECONDS,
  type InputFrame,
  type LevelConfigInput,
  LevelConfigSchema,
  type PhysicsAdapterIdentity,
  type Replay,
  type ReplayHeader,
  ReplaySchema,
  type Seed,
  type SimulationSnapshot,
  seconds,
} from "@greyboxed/contracts";
import { createInputFrame } from "./input";
import { SimulationWorld } from "./world";

const FNV_OFFSET_BASIS = 0x811c_9dc5;
const FNV_PRIME = 0x0100_0193;

export class ReplayMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReplayMismatchError";
  }
}

export interface ReplayRecorderOptions {
  readonly seed: Seed;
  readonly levelId: string;
  readonly tickRate: number;
  readonly physicsAdapter: PhysicsAdapterIdentity;
}

export class ReplayRecorder {
  private readonly header: ReplayHeader;
  private readonly recordedFrames: InputFrame[] = [];

  constructor(options: ReplayRecorderOptions) {
    this.header = {
      seed: options.seed,
      levelId: options.levelId,
      tickRate: options.tickRate,
      physicsAdapter: options.physicsAdapter,
    };
  }

  record(frame: InputFrame): void {
    this.recordedFrames.push(createInputFrame(frame.tick, frame.intent));
  }

  build(): Replay {
    return ReplaySchema.parse({
      header: this.header,
      frames: this.recordedFrames,
    });
  }
}

function serializeEntity(entity: EntitySnapshot): string {
  const base = [
    entity.kind,
    entity.id,
    entity.position.x.toString(),
    entity.position.y.toString(),
    entity.position.z.toString(),
    entity.velocity.x.toString(),
    entity.velocity.y.toString(),
    entity.velocity.z.toString(),
    entity.rotation.x.toString(),
    entity.rotation.y.toString(),
    entity.rotation.z.toString(),
    entity.rotation.w.toString(),
    entity.halfExtent.toString(),
  ];

  switch (entity.kind) {
    case "player":
      base.push(entity.grounded ? "1" : "0");
      break;
    case "prop":
      break;
  }

  return base.join(",");
}

export function hashSnapshot(snapshot: SimulationSnapshot): string {
  const payload = [
    `tick:${String(snapshot.tick)}`,
    `seed:${String(snapshot.seed)}`,
    ...snapshot.entities.map((entity) => serializeEntity(entity)),
  ].join("|");

  let hash = FNV_OFFSET_BASIS;
  for (let i = 0; i < payload.length; i += 1) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

export async function runReplay(
  rawReplay: Replay,
  createPhysics: CreatePhysicsPort,
  levelOverrides: Partial<LevelConfigInput> = {},
): Promise<SimulationSnapshot> {
  const replay = ReplaySchema.parse(rawReplay);
  const level = LevelConfigSchema.parse({
    ...DEFAULT_LEVEL_CONFIG,
    ...levelOverrides,
  });

  if (replay.header.levelId !== level.id) {
    throw new ReplayMismatchError(
      `Replay level mismatch: expected ${level.id}, received ${replay.header.levelId}`,
    );
  }

  const fixedTimestep =
    replay.header.tickRate === DEFAULT_GAME_CONFIG.tickRate
      ? FIXED_TIMESTEP_SECONDS
      : seconds(1 / replay.header.tickRate);

  const world = await SimulationWorld.create(createPhysics, {
    seed: replay.header.seed,
    level,
    config: {
      tickRate: replay.header.tickRate,
      fixedTimestepSeconds: fixedTimestep,
    },
  });

  try {
    const actualAdapter = world.physicsAdapter;
    const expectedAdapter = replay.header.physicsAdapter;
    if (
      actualAdapter.id !== expectedAdapter.id ||
      actualAdapter.version !== expectedAdapter.version
    ) {
      throw new ReplayMismatchError(
        `Replay physics adapter mismatch: expected ${expectedAdapter.id}@${expectedAdapter.version}, active ${actualAdapter.id}@${actualAdapter.version}`,
      );
    }

    for (const frame of replay.frames) {
      world.step(frame);
    }

    return world.getSnapshot();
  } finally {
    world.dispose();
  }
}
