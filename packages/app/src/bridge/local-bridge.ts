import type {
  InputSource,
  LevelConfig,
  LevelConfigInput,
  RenderFrame,
  Replay,
  SimulationBridge,
  SimulationBridgeOptions,
} from "@greyboxed/contracts";
import { SimulationFramePacer, SimulationHost } from "@greyboxed/sim";

class LocalSimulationBridge implements SimulationBridge {
  readonly runtime = "local";
  private currentLevel: LevelConfig;
  private readonly host: SimulationHost;
  private readonly pacer: SimulationFramePacer;

  constructor(host: SimulationHost) {
    this.host = host;
    this.currentLevel = host.level;
    this.pacer = new SimulationFramePacer({ initialSnapshot: host.initialSnapshot });
  }

  get level(): LevelConfig {
    return this.currentLevel;
  }

  advanceFrame(deltaSeconds: number, inputSource: InputSource): RenderFrame {
    return this.pacer.paceFrame(deltaSeconds, inputSource, (frame) => {
      this.pacer.ingestStepOutput(this.host.advance(frame));
    });
  }

  async loadLevel(level: LevelConfigInput): Promise<LevelConfig> {
    const nextLevel = await this.host.loadLevel(level);
    this.currentLevel = nextLevel;
    this.pacer.reset(this.host.initialSnapshot);
    return nextLevel;
  }

  exportReplay(): Promise<Replay> {
    return Promise.resolve(this.host.buildReplay());
  }

  dispose(): void {
    this.host.dispose();
  }
}

export async function createLocalBridge(
  options: SimulationBridgeOptions,
): Promise<SimulationBridge> {
  const host = await SimulationHost.create(options);
  return new LocalSimulationBridge(host);
}
