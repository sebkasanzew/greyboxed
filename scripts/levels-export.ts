import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { validateBytes } from "gltf-validator";
import type { LevelConfig } from "../packages/contracts/src/index.ts";
import { parseFlagCliArgs, registerWorkspaceHooks } from "./lib/workspace-hooks.ts";

const USAGE = "Usage: pnpm levels:export <input.level.json | preset-id> --out <output.glb>";
const PROCEDURAL_PRESETS = new Set(["spiral-tower", "parkour-gauntlet", "crate-courtyard"]);

function isProceduralPreset(
  source: string,
): source is "spiral-tower" | "parkour-gauntlet" | "crate-courtyard" {
  return PROCEDURAL_PRESETS.has(source);
}

async function resolveLevelSource(source: string): Promise<LevelConfig> {
  const { DEFAULT_LEVEL_CONFIG, LevelConfigSchema } = await import(
    "../packages/contracts/src/index.ts"
  );
  if (source === "default") return DEFAULT_LEVEL_CONFIG;
  if (source === "courtyard") {
    const { COURTYARD_SAMPLE_LEVEL } = await import(
      "../packages/app/src/level-gltf/courtyard-sample.ts"
    );
    return COURTYARD_SAMPLE_LEVEL;
  }
  if (isProceduralPreset(source)) {
    const { generateProceduralLevel } = await import("../packages/app/src/level-procedural-gen.ts");
    return generateProceduralLevel(source, 42);
  }
  const raw: unknown = JSON.parse(await readFile(path.resolve(source), "utf8"));
  return LevelConfigSchema.parse(raw);
}

async function main(): Promise<void> {
  registerWorkspaceHooks();
  const { positional: source, flags } = parseFlagCliArgs(process.argv.slice(2), ["--out"], USAGE);
  const outPath = flags.get("--out");
  if (outPath === undefined) throw new Error(USAGE);

  const level = await resolveLevelSource(source);
  const { exportLevelDocument } = await import("../packages/app/src/level-gltf/export.ts");
  const doc = exportLevelDocument(level);
  const bytes = await new NodeIO().writeBinary(doc);

  const report = await validateBytes(bytes);
  if (report.issues.numErrors > 0 || report.issues.numWarnings > 0) {
    const messages = report.issues.messages
      .filter((msg) => msg.severity <= 1)
      .map((msg) => `  [gltf-validator:${msg.code}] ${msg.message} (${msg.pointer ?? "/"})`)
      .join("\n");
    throw new Error(
      `Exported .glb failed gltf-validator (${report.issues.numErrors} error(s), ${report.issues.numWarnings} warning(s)):\n${messages}`,
    );
  }

  const outAbs = path.resolve(outPath);
  await mkdir(path.dirname(outAbs), { recursive: true });
  await writeFile(outAbs, bytes);

  const nodeCount = doc.getRoot().listNodes().length;
  process.stdout.write(
    `levels:export: ok "${level.id}" -> ${outPath} (${bytes.byteLength} bytes, ${nodeCount} nodes, gltf-errors=0, gltf-warnings=0)\n`,
  );
}

await main();
