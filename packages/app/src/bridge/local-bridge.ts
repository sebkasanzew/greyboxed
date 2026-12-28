import type {
  InputFrame,
  LevelConfig,
  SimulationBridge,
  SimulationBridgeOptions,
  SnapshotListener,
} from "@greyboxed/contracts";
import { SimulationHost } from "./simulation-host";

class LocalSimulationBridge implements SimulationBridge {
  readonly runtime = "local";
  readonly level: LevelConfig;
  private readonly host: SimulationHost;
  private readonly listeners = new Set<SnapshotListener>();

  constructor(host: SimulationHost) {
    this.host = host;
    this.level = host.level;
  }

  submitInput(frame: InputFrame): void {
    const pair = this.host.advance(frame);
    for (const listener of this.listeners) {
      listener(pair);
    }
  }

  onSnapshots(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.host.snapshots);
    return () => {
      this.listeners.delete(listener);
    };
  }

  dispose(): void {
    this.listeners.clear();
    this.host.dispose();
  }
}

export async function createLocalBridge(
  options: SimulationBridgeOptions,
): Promise<SimulationBridge> {
  return new LocalSimulationBridge(await SimulationHost.create(options));
}
