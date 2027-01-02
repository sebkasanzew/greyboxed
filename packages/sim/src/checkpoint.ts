import {
  type CheckpointEntityEntry,
  type CheckpointFixedBodyEntry,
  type EntityId,
  type GameConfig,
  type LevelConfig,
  type PhysicsRuntimeIdentity,
  PLAYER_ENTITY_ID,
  type PlayerEntityState,
  type SimulationCheckpoint,
  type SimulationCheckpointInput,
  SimulationCheckpointSchema,
} from "@greyboxed/contracts";
import { decodeBase64Bytes, encodeBytesToBase64 } from "./base64";

/** Error thrown when a simulation checkpoint fails validation or runtime/level matching. */
export class CheckpointMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CheckpointMismatchError";
  }
}

export { encodeBytesToBase64 };

export function decodeBase64ToBytes(encoded: string): Uint8Array {
  return decodeBase64Bytes(encoded, (message) => new CheckpointMismatchError(message));
}

interface DecodedCheckpointPayload {
  readonly checkpoint: SimulationCheckpoint;
  readonly rapierBytes: Uint8Array;
  readonly fixedHandles: readonly CheckpointFixedBodyEntry[];
  readonly dynamicHandles: ReadonlyMap<EntityId, { bodyHandle: number; colliderHandle: number }>;
}

export interface RegisteredEntityRecord {
  readonly id: EntityId;
  readonly visual: CheckpointEntityEntry["visual"];
  state: CheckpointEntityEntry["state"];
}

export function decodeAndValidateCheckpoint(
  rawCheckpoint: SimulationCheckpointInput,
  level: LevelConfig,
  config: GameConfig,
  activeRuntime: PhysicsRuntimeIdentity,
): DecodedCheckpointPayload {
  const checkpoint = SimulationCheckpointSchema.parse(rawCheckpoint);
  if (checkpoint.levelId !== level.id) {
    throw new CheckpointMismatchError(
      `Checkpoint level mismatch: expected ${level.id}, received ${checkpoint.levelId}`,
    );
  }
  if (checkpoint.tickRate !== config.tickRate) {
    throw new CheckpointMismatchError(
      `Checkpoint tickRate mismatch: expected ${String(config.tickRate)}, received ${String(checkpoint.tickRate)}`,
    );
  }
  if (
    checkpoint.physicsRuntime.id !== activeRuntime.id ||
    checkpoint.physicsRuntime.version !== activeRuntime.version
  ) {
    throw new CheckpointMismatchError(
      `Checkpoint physics runtime mismatch: expected ${activeRuntime.id}@${activeRuntime.version}, received ${checkpoint.physicsRuntime.id}@${checkpoint.physicsRuntime.version}`,
    );
  }

  const rapierBytes = decodeBase64ToBytes(checkpoint.rapierSnapshotBase64);
  const dynamicHandles = new Map<EntityId, { bodyHandle: number; colliderHandle: number }>();
  for (const entry of checkpoint.entities) {
    dynamicHandles.set(entry.id, {
      bodyHandle: entry.bodyHandle,
      colliderHandle: entry.colliderHandle,
    });
  }

  return {
    checkpoint,
    rapierBytes,
    fixedHandles: checkpoint.fixedBodies,
    dynamicHandles,
  };
}

export function buildEntityRegistryFromCheckpoint(entries: readonly CheckpointEntityEntry[]): {
  readonly entities: Map<EntityId, RegisteredEntityRecord>;
  readonly playerRecord: RegisteredEntityRecord;
  readonly playerState: PlayerEntityState;
} {
  const entities = new Map<EntityId, RegisteredEntityRecord>();
  let playerRecord: RegisteredEntityRecord | undefined;
  let playerState: PlayerEntityState | undefined;

  for (const entry of entries) {
    const record: RegisteredEntityRecord = {
      id: entry.id,
      visual: entry.visual,
      state: entry.state,
    };
    entities.set(entry.id, record);
    if (entry.id === PLAYER_ENTITY_ID && entry.state.kind === "player") {
      playerRecord = record;
      playerState = entry.state;
    }
  }

  if (playerRecord === undefined || playerState === undefined) {
    throw new CheckpointMismatchError(
      `Checkpoint is missing required player entity "${PLAYER_ENTITY_ID}"`,
    );
  }

  return { entities, playerRecord, playerState };
}

export function buildCheckpointEntities(
  records: Iterable<RegisteredEntityRecord>,
  dynamicHandles: ReadonlyMap<EntityId, { bodyHandle: number; colliderHandle: number }>,
): CheckpointEntityEntry[] {
  const entries: CheckpointEntityEntry[] = [];
  for (const record of records) {
    const handles = dynamicHandles.get(record.id);
    if (handles === undefined) {
      throw new CheckpointMismatchError(
        `Missing physics handles for dynamic entity "${record.id}"`,
      );
    }
    entries.push({
      id: record.id,
      visual: record.visual,
      state: record.state,
      bodyHandle: handles.bodyHandle,
      colliderHandle: handles.colliderHandle,
    });
  }
  return entries;
}

export function createSimulationCheckpoint(params: {
  readonly tick: SimulationCheckpoint["tick"];
  readonly seed: SimulationCheckpoint["seed"];
  readonly prngState: number;
  readonly levelId: string;
  readonly tickRate: number;
  readonly physicsRuntime: PhysicsRuntimeIdentity;
  readonly rapierBytes: Uint8Array;
  readonly fixedBodies: readonly CheckpointFixedBodyEntry[];
  readonly records: Iterable<RegisteredEntityRecord>;
  readonly dynamicHandles: ReadonlyMap<EntityId, { bodyHandle: number; colliderHandle: number }>;
  readonly playerRespawnPoint?: SimulationCheckpoint["playerRespawnPoint"];
}): SimulationCheckpoint {
  return SimulationCheckpointSchema.parse({
    version: 1,
    tick: params.tick,
    seed: params.seed,
    prngState: params.prngState,
    levelId: params.levelId,
    tickRate: params.tickRate,
    physicsRuntime: params.physicsRuntime,
    rapierSnapshotBase64: encodeBytesToBase64(params.rapierBytes),
    fixedBodies: params.fixedBodies,
    entities: buildCheckpointEntities(params.records, params.dynamicHandles),
    ...(params.playerRespawnPoint !== undefined
      ? { playerRespawnPoint: params.playerRespawnPoint }
      : {}),
  });
}
