import type {
  InputSource,
  LevelConfig,
  RenderFrame,
  Replay,
  SimulationBridge,
  SimulationBridgeOptions,
} from "@greyboxed/contracts";
import { SimulationFramePacer, SimulationHost } from "@greyboxed/sim";

class LocalSimulationBridge implements SimulationBridge {
  readonly runtime = "local";
  readonly level: LevelConfig;
  private readonly host: SimulationHost;
  private readonly pacer: SimulationFramePacer;

  constructor(host: SimulationHost) {
    this.host = host;
    this.level = host.level;
    this.pacer = new SimulationFramePacer({ initialSnapshot: host.initialSnapshot });
  }

  advanceFrame(deltaSeconds: number, inputSource: InputSource): RenderFrame {
    return this.pacer.paceFrame(deltaSeconds, inputSource, (frame) => {
      this.pacer.ingestStepOutput(this.host.advance(frame));
    });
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
