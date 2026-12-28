import type {
  InputFrame,
  LevelConfig,
  SimulationBridgeOptions,
  SnapshotPair,
} from "@greyboxed/contracts";
import { createRapierPhysics } from "@greyboxed/physics-rapier";
import { SimulationWorld } from "@greyboxed/sim";

/**
 * Runs the Simulation and tracks the previous/current Snapshot pair.
 * Shared by the in-thread bridge and the worker entry so both behave identically.
 */
export class SimulationHost {
  readonly level: LevelConfig;
  private readonly world: SimulationWorld;
  private pair: SnapshotPair;

  private constructor(world: SimulationWorld) {
    this.world = world;
    this.level = world.level;
    const initial = world.getSnapshot();
    this.pair = { previous: initial, current: initial };
  }

  static async create(options: SimulationBridgeOptions): Promise<SimulationHost> {
    const world = await SimulationWorld.create(createRapierPhysics, options);
    return new SimulationHost(world);
  }

  get snapshots(): SnapshotPair {
    return this.pair;
  }

  advance(frame: InputFrame): SnapshotPair {
    this.world.step(frame);
    this.pair = { previous: this.pair.current, current: this.world.getSnapshot() };
    return this.pair;
  }

  dispose(): void {
    this.world.dispose();
  }
}
