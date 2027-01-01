import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type * as ContractsModule from "../packages/contracts/src/index.ts";
import type * as SimModule from "../packages/sim/src/index.ts";

const DEFAULT_SEEDS: readonly number[] = [42, 1337, 9001];
const DEFAULT_TICKS_PER_SEED = 120;
const EXTENSION_PATTERN = /\.[cm]?[jt]s$|\.json$|\.wasm$/i;

export interface PhysicsRuntimeSummary {
  readonly id: string;
  readonly version: string;
}

export interface SeedDeterminismResult {
  readonly seed: number;
  readonly hash: string;
  readonly replayMatches: boolean;
}

export interface DeterminismReport {
  readonly ok: boolean;
  readonly physicsRuntime: PhysicsRuntimeSummary;
  readonly ticksPerSeed: number;
  readonly seeds: readonly SeedDeterminismResult[];
  readonly elapsedMs: number;
}

export interface DeterminismOptions {
  readonly seeds?: readonly number[];
  readonly ticksPerSeed?: number;
}

interface WorkspaceModules {
  readonly contracts: typeof ContractsModule;
  readonly sim: typeof SimModule;
}

let cachedModules: Promise<WorkspaceModules> | undefined;

function registerWorkspaceTsHooks(): void {
  registerHooks({
    resolve(specifier, context, nextResolve) {
      const isRelative = specifier.startsWith("./") || specifier.startsWith("../");
      const hasExtension = EXTENSION_PATTERN.test(specifier);
      const parentUrl = context.parentURL;
      if (isRelative && !hasExtension && parentUrl !== undefined && parentUrl.startsWith("file:")) {
        const candidate = new URL(`${specifier}.ts`, parentUrl);
        if (existsSync(fileURLToPath(candidate))) {
          return { url: candidate.href, shortCircuit: true };
        }
      }
      return nextResolve(specifier, context);
    },
  });
}

function loadWorkspaceModules(): Promise<WorkspaceModules> {
  if (cachedModules === undefined) {
    cachedModules = Promise.all([
      import("../packages/contracts/src/index.ts"),
      import("../packages/sim/src/index.ts"),
    ]).then(([contracts, sim]) => ({ contracts, sim }));
  }
  return cachedModules;
}

function buildScriptedIntent(stepIndex: number): {
  readonly moveX: number;
  readonly moveZ: number;
  readonly lookYaw: number;
  readonly lookPitch: number;
  readonly jump: boolean;
  readonly reset: boolean;
} {
  return {
    moveX: stepIndex % 30 < 15 ? 0.75 : -0.5,
    moveZ: stepIndex % 40 < 20 ? -1 : 0.4,
    lookYaw: Math.sin(stepIndex * 0.1) * 1.2,
    lookPitch: Math.cos(stepIndex * 0.08) * 0.35,
    jump: stepIndex % 35 === 5,
    reset: stepIndex === 80,
  };
}

async function runSeedCheck(
  modules: WorkspaceModules,
  rawSeed: number,
  ticksPerSeed: number,
): Promise<{
  readonly entry: SeedDeterminismResult;
  readonly runsMatch: boolean;
  readonly hashB: string;
  readonly replayHash: string;
}> {
  const { DEFAULT_LEVEL_CONFIG, DEFAULT_TICK_RATE, seed, tick } = modules.contracts;
  const { createInputFrame, hashSnapshot, ReplayRecorder, runReplay, SimulationWorld } =
    modules.sim;

  const brandedSeed = seed(rawSeed);
  const worldA = await SimulationWorld.create({ seed: brandedSeed });
  const worldB = await SimulationWorld.create({ seed: brandedSeed });
  const recorder = new ReplayRecorder({
    seed: brandedSeed,
    levelId: DEFAULT_LEVEL_CONFIG.id,
    tickRate: DEFAULT_TICK_RATE,
    physicsRuntime: worldA.physicsRuntime,
  });

  let hashA = "";
  let hashB = "";
  try {
    for (let stepIndex = 0; stepIndex < ticksPerSeed; stepIndex += 1) {
      const frame = createInputFrame(tick(stepIndex), buildScriptedIntent(stepIndex));
      recorder.record(frame);
      worldA.step(frame);
      worldB.step(frame);
    }
    hashA = hashSnapshot(worldA.getSnapshot());
    hashB = hashSnapshot(worldB.getSnapshot());
  } finally {
    worldA.dispose();
    worldB.dispose();
  }

  const replaySnapshot = await runReplay(recorder.build());
  const replayHash = hashSnapshot(replaySnapshot);
  const runsMatch = hashA === hashB;
  const replayMatches = replayHash === hashA;

  return {
    entry: { seed: rawSeed, hash: hashA, replayMatches },
    runsMatch,
    hashB,
    replayHash,
  };
}

export async function verifyDeterminism(
  options: DeterminismOptions = {},
): Promise<DeterminismReport> {
  const seeds = options.seeds ?? DEFAULT_SEEDS;
  const ticksPerSeed = options.ticksPerSeed ?? DEFAULT_TICKS_PER_SEED;
  if (!Number.isInteger(ticksPerSeed) || ticksPerSeed <= 0) {
    throw new RangeError(
      `ticksPerSeed must be a positive integer, received ${String(ticksPerSeed)}`,
    );
  }
  if (seeds.length === 0) {
    throw new RangeError("seeds must contain at least one seed");
  }

  const startedAt = performance.now();
  const modules = await loadWorkspaceModules();
  const checks = await Promise.all(
    seeds.map((rawSeed) => runSeedCheck(modules, rawSeed, ticksPerSeed)),
  );
  const results: SeedDeterminismResult[] = [];
  let ok = true;

  for (const check of checks) {
    results.push(check.entry);
    if (!check.runsMatch || !check.entry.replayMatches) {
      ok = false;
      process.stderr.write(
        `determinism: seed ${check.entry.seed} mismatch (runA=${check.entry.hash}, runB=${check.hashB}, replay=${check.replayHash})\n`,
      );
    }
  }

  return {
    ok,
    physicsRuntime: modules.sim.RAPIER_PHYSICS_RUNTIME,
    ticksPerSeed,
    seeds: results,
    elapsedMs: Math.round(performance.now() - startedAt),
  };
}

async function main(argv: readonly string[]): Promise<void> {
  const asJson = argv.includes("--json");
  const report = await verifyDeterminism();

  if (asJson) {
    process.stdout.write(`${JSON.stringify(report)}\n`);
  } else {
    const status = report.ok ? "OK" : "FAIL";
    const runtime = `${report.physicsRuntime.id}@${report.physicsRuntime.version}`;
    process.stdout.write(
      `determinism: ${status} (${runtime}, ${report.seeds.length} seeds x ${report.ticksPerSeed} ticks, ${report.elapsedMs}ms)\n`,
    );
  }

  if (!report.ok) {
    process.exitCode = 1;
  }
}

const isEntrypoint =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  registerWorkspaceTsHooks();
  await main(process.argv.slice(2));
}
