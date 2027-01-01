import {
  type EntityId,
  type KinematicPlatformSpec,
  type LevelConfig,
  PLAYER_ENTITY_ID,
  type Seconds,
  type SimulationEvent,
  type Tick,
  type TriggerVolume,
  type Vec3Meters,
  type Vec3MetersPerSecond,
  type VisualSpec,
  vec3Meters,
  vec3MetersPerSecond,
} from "@greyboxed/contracts";
import type { SensorOverlapEvent } from "./physics-helpers";
import type { DeterministicPhysicsWorld } from "./physics-world";

function computePlatformPosition(spec: KinematicPlatformSpec, atTick: number): Vec3Meters {
  const phase =
    0.5 * (1 - Math.cos((2 * Math.PI * (atTick % spec.periodTicks)) / spec.periodTicks));
  return vec3Meters(
    spec.origin.x + spec.travelOffset.x * phase,
    spec.origin.y + spec.travelOffset.y * phase,
    spec.origin.z + spec.travelOffset.z * phase,
  );
}

function computePlatformVelocity(
  previous: Vec3Meters,
  target: Vec3Meters,
  timestep: Seconds,
): Vec3MetersPerSecond {
  return vec3MetersPerSecond(
    (target.x - previous.x) / timestep,
    (target.y - previous.y) / timestep,
    (target.z - previous.z) / timestep,
  );
}

function resolveCheckpointRespawn(volume: TriggerVolume, defaultSpawn: Vec3Meters): Vec3Meters {
  return vec3Meters(
    volume.position.x,
    Math.max(volume.position.y, defaultSpawn.y),
    volume.position.z,
  );
}

export class LevelMechanisms {
  private readonly triggersById = new Map<EntityId, TriggerVolume>();
  private readonly platformVelocities = new Map<EntityId, Vec3MetersPerSecond>();
  private playerRespawnPoint: Vec3Meters = vec3Meters(0, 0, 0);

  populate(
    level: LevelConfig,
    physics: DeterministicPhysicsWorld,
    registerPlatform: (id: EntityId, visual: VisualSpec) => void,
  ): void {
    this.playerRespawnPoint = level.playerSpawn;
    for (const volume of level.triggerVolumes) {
      physics.spawnSensor(volume);
      this.triggersById.set(volume.id, volume);
    }
    for (const platform of level.kinematicPlatforms) {
      physics.spawnBody({ ...platform, position: platform.origin, motion: "kinematic" });
      this.platformVelocities.set(platform.id, vec3MetersPerSecond(0, 0, 0));
      registerPlatform(platform.id, platform.visual);
    }
  }

  advancePlatforms(
    platforms: readonly KinematicPlatformSpec[],
    stepTick: Tick,
    dt: Seconds,
    physics: DeterministicPhysicsWorld,
  ): void {
    for (const platform of platforms) {
      const prev = computePlatformPosition(platform, stepTick);
      const target = computePlatformPosition(platform, stepTick + 1);
      this.platformVelocities.set(platform.id, computePlatformVelocity(prev, target, dt));
      physics.setNextKinematicTranslation(platform.id, target);
    }
  }

  applyPlatformCarry(
    groundEntityId: EntityId | undefined,
    velocity: Vec3MetersPerSecond,
  ): Vec3MetersPerSecond {
    const carry =
      groundEntityId !== undefined ? this.platformVelocities.get(groundEntityId) : undefined;
    if (carry === undefined) {
      return velocity;
    }
    return vec3MetersPerSecond(velocity.x + carry.x, velocity.y, velocity.z + carry.z);
  }

  processSensorEvents(
    stepTick: Tick,
    sensorEvents: readonly SensorOverlapEvent[],
    defaultSpawn: Vec3Meters,
    physics: DeterministicPhysicsWorld,
  ): SimulationEvent[] {
    const triggerEvents: SimulationEvent[] = [];
    for (const overlap of sensorEvents) {
      const volume = this.triggersById.get(overlap.triggerId);
      if (volume === undefined) {
        continue;
      }
      triggerEvents.push({
        tick: stepTick,
        type: overlap.entered ? "trigger_entered" : "trigger_exited",
        triggerId: overlap.triggerId,
        triggerKind: volume.kind,
        entityId: overlap.entityId,
      });
      if (!overlap.entered || overlap.entityId !== PLAYER_ENTITY_ID) {
        continue;
      }
      if (volume.kind === "checkpoint") {
        this.playerRespawnPoint = resolveCheckpointRespawn(volume, defaultSpawn);
      } else if (volume.kind === "hazard") {
        physics.setTranslationAndZeroVelocity(PLAYER_ENTITY_ID, this.playerRespawnPoint);
      }
    }
    return triggerEvents;
  }

  velocityFor(id: EntityId): Vec3MetersPerSecond | undefined {
    return this.platformVelocities.get(id);
  }

  get respawnPoint(): Vec3Meters {
    return this.playerRespawnPoint;
  }

  restoreRespawnPoint(point: Vec3Meters): void {
    this.playerRespawnPoint = point;
  }

  syncPlatformVelocities(
    platforms: readonly KinematicPlatformSpec[],
    restoredTick: Tick,
    dt: Seconds,
  ): void {
    for (const platform of platforms) {
      if (restoredTick === 0) {
        this.platformVelocities.set(platform.id, vec3MetersPerSecond(0, 0, 0));
      } else {
        const prev = computePlatformPosition(platform, restoredTick - 1);
        const current = computePlatformPosition(platform, restoredTick);
        this.platformVelocities.set(platform.id, computePlatformVelocity(prev, current, dt));
      }
    }
  }

  clear(): void {
    this.triggersById.clear();
    this.platformVelocities.clear();
  }
}
