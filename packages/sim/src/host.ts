import {
  type InputFrame,
  type LevelConfig,
  type LevelConfigInput,
  LevelConfigSchema,
  type Replay,
  type SimulationBridgeOptions,
  type SimulationCheckpoint,
  type SimulationCheckpointInput,
  type SimulationSnapshot,
  type SimulationStepOutput,
} from "@greyboxed/contracts";
import { InputFrameQueue } from "./input";
import { ReplayRecorder } from "./replay";
import { SimulationWorld } from "./world";

function createRecorder(world: SimulationWorld): ReplayRecorder {
  return new ReplayRecorder({
    seed: world.config.seed,
    levelId: world.level.id,
    tickRate: world.config.tickRate,
    physicsRuntime: world.physicsRuntime,
  });
}

/** High-level headless host coordinating {@link SimulationWorld}, input queuing, and replay recording. */
export class SimulationHost {
  private world: SimulationWorld;
  private readonly inputQueue: InputFrameQueue;
  private recorder: ReplayRecorder;

  private constructor(world: SimulationWorld) {
    this.world = world;
    this.inputQueue = new InputFrameQueue();
    this.recorder = createRecorder(world);
  }

  static async create(options: SimulationBridgeOptions = {}): Promise<SimulationHost> {
    const world = await SimulationWorld.create(options);
    return new SimulationHost(world);
  }

  get level(): LevelConfig {
    return this.world.level;
  }

  get initialSnapshot(): SimulationSnapshot {
    return this.world.getSnapshot();
  }

  async loadLevel(level: LevelConfigInput): Promise<LevelConfig> {
    const parsedLevel = LevelConfigSchema.parse(level);
    const nextWorld = await SimulationWorld.create({
      seed: this.world.config.seed,
      level: parsedLevel,
      config: this.world.config,
    });
    this.world.dispose();
    this.world = nextWorld;
    this.inputQueue.clear();
    this.recorder = createRecorder(nextWorld);
    return nextWorld.level;
  }

  advance(frame: InputFrame): SimulationStepOutput {
    this.inputQueue.submit(frame);
    const dueFrame = this.inputQueue.consumeForTick(this.world.tick);
    this.recorder.record(dueFrame);
    return this.world.step(dueFrame);
  }

  takeCheckpoint(): SimulationCheckpoint {
    return this.world.takeCheckpoint();
  }

  restoreCheckpoint(rawCheckpoint: SimulationCheckpointInput): SimulationSnapshot {
    this.world.restoreCheckpoint(rawCheckpoint);
    this.inputQueue.clear();
    this.recorder = createRecorder(this.world);
    return this.world.getSnapshot();
  }

  buildReplay(): Replay {
    return this.recorder.build();
  }

  dispose(): void {
    this.inputQueue.clear();
    this.world.dispose();
  }
}
