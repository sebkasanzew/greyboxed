import type {
  SimRuntimePreference,
  SimulationBridge,
  SimulationBridgeOptions,
} from "@greyboxed/contracts";

export async function createSimulationBridge(
  runtime: SimRuntimePreference,
  options: SimulationBridgeOptions,
): Promise<SimulationBridge> {
  if (runtime === "worker") {
    const { createWorkerBridge } = await import("./worker-bridge");
    return createWorkerBridge(options);
  }
  const { createLocalBridge } = await import("./local-bridge");
  return createLocalBridge(options);
}
