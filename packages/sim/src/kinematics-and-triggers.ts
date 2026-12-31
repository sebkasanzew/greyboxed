import {
  type EntityId,
  type KinematicPlatformSpec,
  type LevelConfig,
  PLAYER_ENTITY_ID,
  type Seconds,
  type SimulationEvent,
  type Tick,
  type TriggerKind,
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

function buildTriggerStepEvents(
  stepTick: Tick,
  sensorEvents: readonly SensorOverlapEvent[],
  triggerKinds: ReadonlyMap<EntityId, TriggerKind>,
): SimulationEvent[] {
  const events: SimulationEvent[] = [];
  for (const overlap of sensorEvents) {
    const triggerKind = triggerKinds.get(overlap.triggerId);
    if (triggerKind === undefined) {
      continue;
    }
    events.push({
      tick: stepTick,
      type: overlap.entered ? "trigger_entered" : "trigger_exited",
      triggerId: overlap.triggerId,
      triggerKind,
      entityId: overlap.entityId,
    });
  }
  return events;
}

export class LevelMechanisms {
  private readonly triggerVolumesById = new Map<EntityId, TriggerVolume>();
  private readonly triggerKindsById = new Map<EntityId, TriggerKind>();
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
      this.triggerVolumesById.set(volume.id, volume);
      this.triggerKindsById.set(volume.id, volume.kind);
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
    const triggerEvents = buildTriggerStepEvents(stepTick, sensorEvents, this.triggerKindsById);
    for (const event of triggerEvents) {
      if (event.type !== "trigger_entered" || event.entityId !== PLAYER_ENTITY_ID) {
        continue;
      }
      if (event.triggerKind === "checkpoint") {
        const volume = this.triggerVolumesById.get(event.triggerId);
        if (volume !== undefined) {
          this.playerRespawnPoint = resolveCheckpointRespawn(volume, defaultSpawn);
        }
      } else if (event.triggerKind === "hazard") {
        physics.setTranslationAndZeroVelocity(PLAYER_ENTITY_ID, this.playerRespawnPoint);
      }
    }
    return triggerEvents;
  }

  velocityFor(id: EntityId): Vec3MetersPerSecond | undefined {
    return this.platformVelocities.get(id);
  }

  clear(): void {
    this.triggerVolumesById.clear();
    this.triggerKindsById.clear();
    this.platformVelocities.clear();
  }
}
