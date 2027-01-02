import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { type Document, NodeIO } from "@gltf-transform/core";
import { validateBytes } from "gltf-validator";
import { parseFlagCliArgs, registerWorkspaceHooks } from "./lib/workspace-hooks.ts";

const USAGE =
  "Usage: pnpm levels:compile <input.glb> [--out <output.level.json>] [--art-out <output.art.glb>]";

async function writeWithDir(filePath: string, data: string | Uint8Array): Promise<void> {
  const abs = path.resolve(filePath);
  await mkdir(path.dirname(abs), { recursive: true });
  await writeFile(abs, data);
}

async function assertValidGlb(bytes: Uint8Array, label: string): Promise<void> {
  const report = await validateBytes(bytes);
  if (report.issues.numErrors === 0) return;
  const messages = report.issues.messages
    .filter((msg) => msg.severity === 0)
    .map((msg) => `  [gltf-validator:${msg.code}] ${msg.message} (${msg.pointer ?? "/"})`)
    .join("\n");
  throw new Error(
    `${label} failed gltf-validator (${report.issues.numErrors} error(s)):\n${messages}`,
  );
}

async function emitCompiledOutputs(
  io: NodeIO,
  jsonText: string,
  artDocument: Document | undefined,
  outPath: string | undefined,
  artOutPath: string | undefined,
): Promise<void> {
  if (outPath !== undefined) await writeWithDir(outPath, jsonText);
  if (artOutPath === undefined || artDocument === undefined) return;
  const artBytes = await io.writeBinary(artDocument);
  await assertValidGlb(artBytes, "Extracted art .glb");
  await writeWithDir(artOutPath, artBytes);
}

async function main(): Promise<void> {
  registerWorkspaceHooks();
  const { positional: inputPath, flags } = parseFlagCliArgs(
    process.argv.slice(2),
    ["--out", "--art-out"],
    USAGE,
  );
  const outPath = flags.get("--out");
  const artOutPath = flags.get("--art-out");

  const bytes = new Uint8Array(await readFile(path.resolve(inputPath)));
  await assertValidGlb(bytes, "Input .glb");

  const io = new NodeIO();
  const doc = await io.readBinary(bytes);
  const { compileLevelDocument } = await import("../packages/workbench/src/level-gltf/compile.ts");
  const { level, warnings, artDocument } = compileLevelDocument(doc);

  const jsonText = `${JSON.stringify(level, null, 2)}\n`;
  await emitCompiledOutputs(io, jsonText, artDocument, outPath, artOutPath);

  const artNote = artDocument !== undefined ? ", art-extracted=yes" : "";
  process.stdout.write(
    `levels:compile: ok "${level.id}" (${level.staticObjects.length} static, ${level.triggerVolumes.length} triggers, ${level.kinematicPlatforms.length} platforms, ${level.props.length} props, gltf-errors=0, warnings=${warnings.length}${artNote})\n`,
  );
  for (const warning of warnings) process.stdout.write(`  warn: ${warning}\n`);
  if (outPath === undefined) process.stdout.write(jsonText);
}

await main();
