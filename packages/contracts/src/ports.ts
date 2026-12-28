import type {
  GameConfigInput,
  InputFrame,
  LevelConfig,
  LevelConfigInput,
  PhysicsAdapterIdentity,
  SimRuntimePreference,
} from "./schemas";
import type { RenderFrame, SnapshotPair } from "./snapshot";
import type {
  EntityId,
  Meters,
  Quat,
  Seconds,
  Tick,
  Vec3Meters,
  Vec3MetersPerSecond,
} from "./units";

export type PhysicsBodyMotion = "fixed" | "dynamic";

export interface PhysicsBodySpec {
  readonly id: EntityId;
  readonly motion: PhysicsBodyMotion;
  readonly position: Vec3Meters;
  readonly halfExtents: Vec3Meters;
  readonly lockRotations?: boolean;
  readonly frictionless?: boolean;
}

export interface PhysicsBodyState {
  readonly position: Vec3Meters;
  readonly velocity: Vec3MetersPerSecond;
  readonly rotation: Quat;
}

export interface PhysicsWorldOptions {
  readonly gravityY: number;
  readonly timestep: Seconds;
}

export interface PhysicsPort {
  readonly adapter: PhysicsAdapterIdentity;
  spawnBody(spec: PhysicsBodySpec): void;
  setLinearVelocity(id: EntityId, velocity: Vec3MetersPerSecond): void;
  step(): void;
  isGrounded(id: EntityId, probeDistance: Meters): boolean;
  readBody(id: EntityId): PhysicsBodyState;
  reset(): void;
  dispose(): void;
}

export type CreatePhysicsPort = (options: PhysicsWorldOptions) => Promise<PhysicsPort>;

export interface InputSource {
  sampleFrame(targetTick: Tick): InputFrame;
  dispose(): void;
}

export interface SimulationBridgeOptions {
  readonly seed?: number;
  readonly level?: Partial<LevelConfigInput>;
  readonly config?: Partial<GameConfigInput>;
}

export type SnapshotListener = (snapshots: SnapshotPair) => void;

export interface SimulationBridge {
  readonly runtime: SimRuntimePreference;
  readonly level: LevelConfig;
  submitInput(frame: InputFrame): void;
  onSnapshots(listener: SnapshotListener): () => void;
  dispose(): void;
}

export type BridgeCommandMessage =
  | {
      readonly type: "init";
      readonly options: SimulationBridgeOptions;
    }
  | {
      readonly type: "input";
      readonly frame: InputFrame;
    }
  | {
      readonly type: "dispose";
    };

export type BridgeEventMessage =
  | {
      readonly type: "ready";
      readonly level: LevelConfig;
      readonly snapshots: SnapshotPair;
    }
  | {
      readonly type: "snapshots";
      readonly snapshots: SnapshotPair;
    }
  | {
      readonly type: "error";
      readonly message: string;
    };

export interface RenderViewPort {
  readonly backend: string;
  applyFrame(frame: RenderFrame): void;
  resize(width: number, height: number): void;
  dispose(): void;
}
