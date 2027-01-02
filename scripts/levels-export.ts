import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { validateBytes } from "gltf-validator";
import type { LevelConfig } from "../packages/contracts/src/index.ts";
import { isRecord, readRecord } from "./lib/json-guards.ts";
import { parseFlagCliArgs, registerWorkspaceHooks } from "./lib/workspace-hooks.ts";

const USAGE = "Usage: pnpm levels:export <input.level.json | preset-id> --out <output.glb>";

const EXAMPLE_LEVELS_DIR = path.resolve(import.meta.dirname, "../packages/app/examples/levels");

function unpackExampleLevel(mod: unknown): Record<string, unknown> | undefined {
  if (!isRecord(mod)) return undefined;
  const def = readRecord(mod, "exampleLevel");
  return def === undefined ? undefined : readRecord(def, "level");
}

async function findExampleLevel(source: string): Promise<LevelConfig | undefined> {
  if (!existsSync(EXAMPLE_LEVELS_DIR)) return undefined;
  const files = (await readdir(EXAMPLE_LEVELS_DIR))
    .filter((name) => name.endsWith(".ts"))
    .toSorted();
  const modules: unknown[] = await Promise.all(
    files.map((file) => import(pathToFileURL(path.join(EXAMPLE_LEVELS_DIR, file)).href)),
  );
  const rawMatch = modules.map(unpackExampleLevel).find((lvl) => lvl?.["id"] === source);
  if (rawMatch === undefined) return undefined;
  const { LevelConfigSchema } = await import("../packages/contracts/src/index.ts");
  return LevelConfigSchema.parse(rawMatch);
}

async function findBuiltinLevel(source: string): Promise<LevelConfig | undefined> {
  const { DEFAULT_LEVEL_CONFIG } = await import("../packages/contracts/src/index.ts");
  if (source === "default" || source === DEFAULT_LEVEL_CONFIG.id) return DEFAULT_LEVEL_CONFIG;
  return findExampleLevel(source);
}

async function resolveLevelSource(source: string): Promise<LevelConfig> {
  const builtin = await findBuiltinLevel(source);
  if (builtin !== undefined) return builtin;
  const { LevelConfigSchema } = await import("../packages/contracts/src/index.ts");
  const raw: unknown = JSON.parse(await readFile(path.resolve(source), "utf8"));
  return LevelConfigSchema.parse(raw);
}

async function main(): Promise<void> {
  registerWorkspaceHooks();
  const { positional: source, flags } = parseFlagCliArgs(process.argv.slice(2), ["--out"], USAGE);
  const outPath = flags.get("--out");
  if (outPath === undefined) throw new Error(USAGE);

  const level = await resolveLevelSource(source);
  const { exportLevelDocument } = await import("../packages/workbench/src/level-gltf/export.ts");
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
