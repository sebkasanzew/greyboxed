import type { EntityId, Meters, Quat, Seed, Tick, Vec3Meters, Vec3MetersPerSecond } from "./units";

export interface PlayerEntitySnapshot {
  readonly kind: "player";
  readonly id: EntityId;
  readonly position: Vec3Meters;
  readonly velocity: Vec3MetersPerSecond;
  readonly rotation: Quat;
  readonly halfExtent: Meters;
  readonly grounded: boolean;
}

export interface PropEntitySnapshot {
  readonly kind: "prop";
  readonly id: EntityId;
  readonly position: Vec3Meters;
  readonly velocity: Vec3MetersPerSecond;
  readonly rotation: Quat;
  readonly halfExtent: Meters;
}

export type EntitySnapshot = PlayerEntitySnapshot | PropEntitySnapshot;

export interface SimulationSnapshot {
  readonly tick: Tick;
  readonly seed: Seed;
  readonly entities: readonly EntitySnapshot[];
}

export interface SnapshotPair {
  readonly previous: SimulationSnapshot;
  readonly current: SimulationSnapshot;
}

export interface PlayerRenderEntity {
  readonly kind: "player";
  readonly id: EntityId;
  readonly position: Vec3Meters;
  readonly velocity: Vec3MetersPerSecond;
  readonly rotation: Quat;
  readonly halfExtent: Meters;
  readonly grounded: boolean;
}

export interface PropRenderEntity {
  readonly kind: "prop";
  readonly id: EntityId;
  readonly position: Vec3Meters;
  readonly velocity: Vec3MetersPerSecond;
  readonly rotation: Quat;
  readonly halfExtent: Meters;
}

export type RenderEntityState = PlayerRenderEntity | PropRenderEntity;

export interface RenderFrame {
  readonly tick: Tick;
  readonly alpha: number;
  readonly entities: readonly RenderEntityState[];
}
