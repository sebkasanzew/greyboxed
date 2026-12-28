import type {
  InputFrame,
  LevelConfig,
  Replay,
  SimulationBridgeOptions,
  SimulationSnapshot,
  SimulationStepOutput,
} from "@greyboxed/contracts";
import { InputFrameQueue } from "./input";
import { ReplayRecorder } from "./replay";
import { SimulationWorld } from "./world";

export class SimulationHost {
  readonly level: LevelConfig;
  private readonly world: SimulationWorld;
  private readonly inputQueue: InputFrameQueue;
  private readonly recorder: ReplayRecorder;

  private constructor(world: SimulationWorld) {
    this.world = world;
    this.level = world.level;
    this.inputQueue = new InputFrameQueue();
    this.recorder = new ReplayRecorder({
      seed: world.config.seed,
      levelId: world.level.id,
      tickRate: world.config.tickRate,
      physicsRuntime: world.physicsRuntime,
    });
  }

  static async create(options: SimulationBridgeOptions = {}): Promise<SimulationHost> {
    const world = await SimulationWorld.create(options);
    return new SimulationHost(world);
  }

  get initialSnapshot(): SimulationSnapshot {
    return this.world.getSnapshot();
  }

  advance(frame: InputFrame): SimulationStepOutput {
    this.inputQueue.submit(frame);
    const dueFrame = this.inputQueue.consumeForTick(this.world.tick);
    this.recorder.record(dueFrame);
    return this.world.step(dueFrame);
  }

  buildReplay(): Replay {
    return this.recorder.build();
  }

  dispose(): void {
    this.inputQueue.clear();
    this.world.dispose();
  }
}
