import {
  DEFAULT_LEVEL_CONFIG,
  type InputFrame,
  type LevelConfigInput,
  LevelConfigSchema,
  type PhysicsRuntimeIdentity,
  type Replay,
  type ReplayHeader,
  type ReplayInput,
  ReplaySchema,
  type Seed,
  type SimulationSnapshot,
  seconds,
} from "@greyboxed/contracts";
import { createInputFrame } from "./input";
import { SimulationWorld } from "./world";

const FNV_OFFSET_BASIS = 0x811c_9dc5;
const FNV_PRIME = 0x0100_0193;

/** Error thrown when a replay mismatches the active level or physics runtime identity. */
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
  readonly physicsRuntime: PhysicsRuntimeIdentity;
}

/** Records sanitized {@link InputFrame} streams into a validated {@link Replay} artifact. */
export class ReplayRecorder {
  private readonly header: ReplayHeader;
  private readonly recordedFrames: InputFrame[] = [];

  constructor(options: ReplayRecorderOptions) {
    this.header = {
      seed: options.seed,
      levelId: options.levelId,
      tickRate: options.tickRate,
      physicsRuntime: options.physicsRuntime,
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

function canonicalSerialize(value: unknown): string {
  if (typeof value === "number") {
    return Object.is(value, -0) ? "0" : String(value);
  }
  if (typeof value !== "object" || value === null) {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item: unknown) => canonicalSerialize(item)).join(",")}]`;
  }
  const keys = Object.keys(value).toSorted();
  const entries = keys.map(
    (key) => `${JSON.stringify(key)}:${canonicalSerialize(Reflect.get(value, key))}`,
  );
  return `{${entries.join(",")}}`;
}

/** Computes a deterministic 32-bit FNV-1a hex hash of a canonicalized {@link SimulationSnapshot}. */
export function hashSnapshot(snapshot: SimulationSnapshot): string {
  const payload = canonicalSerialize(snapshot);
  let hash = FNV_OFFSET_BASIS;
  for (let i = 0; i < payload.length; i += 1) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/** Replays a validated {@link ReplayInput} from scratch and returns the final {@link SimulationSnapshot}. */
export async function runReplay(
  rawReplay: ReplayInput,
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

  const fixedTimestep = seconds(1 / replay.header.tickRate);

  const world = await SimulationWorld.create({
    seed: replay.header.seed,
    level,
    config: {
      tickRate: replay.header.tickRate,
      fixedTimestepSeconds: fixedTimestep,
    },
  });

  try {
    const actualRuntime = world.physicsRuntime;
    const expectedRuntime = replay.header.physicsRuntime;
    if (
      actualRuntime.id !== expectedRuntime.id ||
      actualRuntime.version !== expectedRuntime.version
    ) {
      throw new ReplayMismatchError(
        `Replay physics runtime mismatch: expected ${expectedRuntime.id}@${expectedRuntime.version}, active ${actualRuntime.id}@${actualRuntime.version}`,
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
