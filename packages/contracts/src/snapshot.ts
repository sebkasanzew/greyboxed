import type { TriggerKind, VisualSpec } from "./level";
import type {
  EntityId,
  Meters,
  MetersPerSecond,
  Quat,
  Radians,
  Seconds,
  Seed,
  Tick,
  Vec3Meters,
  Vec3MetersPerSecond,
} from "./units";

export interface PlayerEntityState {
  readonly kind: "player";
  readonly grounded: boolean;
  readonly lookYaw: Radians;
  readonly lookPitch: Radians;
}

export interface PropEntityState {
  readonly kind: "prop";
}

export interface KinematicPlatformEntityState {
  readonly kind: "kinematic_platform";
}

export type EntityState = PlayerEntityState | PropEntityState | KinematicPlatformEntityState;

export interface EntityAnimationState {
  readonly clip: string;
  readonly speed?: number;
  readonly loop?: boolean;
}

export interface EntitySnapshot {
  readonly id: EntityId;
  readonly position: Vec3Meters;
  readonly velocity: Vec3MetersPerSecond;
  readonly rotation: Quat;
  readonly visual: VisualSpec;
  readonly state: EntityState;
  readonly animation?: EntityAnimationState;
}

export type PlayerEntitySnapshot = EntitySnapshot & { readonly state: PlayerEntityState };

export type SimulationEvent =
  | {
      readonly tick: Tick;
      readonly type: "jumped";
      readonly entityId: EntityId;
    }
  | {
      readonly tick: Tick;
      readonly type: "landed";
      readonly entityId: EntityId;
      readonly impactSpeed: MetersPerSecond;
    }
  | {
      readonly tick: Tick;
      readonly type: "collided";
      readonly entityA: EntityId;
      readonly entityB: EntityId;
    }
  | {
      readonly tick: Tick;
      readonly type: "trigger_entered";
      readonly triggerId: EntityId;
      readonly triggerKind: TriggerKind;
      readonly entityId: EntityId;
    }
  | {
      readonly tick: Tick;
      readonly type: "trigger_exited";
      readonly triggerId: EntityId;
      readonly triggerKind: TriggerKind;
      readonly entityId: EntityId;
    }
  | {
      readonly tick: Tick;
      readonly type: "interacted";
      readonly actorId: EntityId;
      readonly targetId: EntityId;
      readonly distanceMeters: Meters;
      readonly hitPoint: Vec3Meters;
    }
  | {
      readonly tick: Tick;
      readonly type: "world_reset";
    };

export interface SimulationSnapshot {
  readonly tick: Tick;
  readonly seed: Seed;
  readonly entities: readonly EntitySnapshot[];
}

export interface SimulationStepOutput {
  readonly snapshot: SimulationSnapshot;
  readonly events: readonly SimulationEvent[];
}

export interface SnapshotPair {
  readonly previous: SimulationSnapshot;
  readonly current: SimulationSnapshot;
}

export interface RenderFrame {
  readonly tick: Tick;
  readonly alpha: number;
  readonly dtSeconds: Seconds;
  readonly entities: readonly EntitySnapshot[];
  readonly events: readonly SimulationEvent[];
}

/** Narrows an {@link EntitySnapshot} to a {@link PlayerEntitySnapshot}. */
export function isPlayerEntity(entity: EntitySnapshot): entity is PlayerEntitySnapshot {
  return entity.state.kind === "player";
}

/** Returns the first player snapshot in `entities`, or `undefined` if none exist. */
export function selectPrimaryPlayer(
  entities: readonly EntitySnapshot[],
): PlayerEntitySnapshot | undefined {
  for (const entity of entities) {
    if (isPlayerEntity(entity)) {
      return entity;
    }
  }
  return undefined;
}
