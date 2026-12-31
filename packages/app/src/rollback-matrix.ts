import {
  LATENCY_MATRIX_PRESETS,
  type NetcodeMetrics,
  type NetcodeSessionConfig,
  sampleDuelBots,
} from "./rollback-duel-bots";
import { RollbackSession } from "./rollback-session";

export type LatencyMatrixResult = readonly NetcodeMetrics[];

export async function runSingleLatencyCase(
  config: NetcodeSessionConfig,
  ticksPerCase: number,
): Promise<NetcodeMetrics> {
  const session = await RollbackSession.create(config);
  try {
    for (let t = 0; t < ticksPerCase; t += 1) {
      const inputs = sampleDuelBots(t);
      session.advanceFrame(inputs.peerA, inputs.peerB);
    }
    return session.getMetrics();
  } finally {
    session.dispose();
  }
}

export async function runLatencyMatrix(ticksPerCase = 300): Promise<LatencyMatrixResult> {
  return Promise.all(
    LATENCY_MATRIX_PRESETS.map((preset) => runSingleLatencyCase(preset, ticksPerCase)),
  );
}
