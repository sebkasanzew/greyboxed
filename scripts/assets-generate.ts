import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeGlbFile } from "./assets-normalize.ts";
import { previewGlbAsset } from "./assets-preview.ts";
import {
  type ArtBible,
  type AssetRole,
  type AssetSidecarMetadata,
  extractSidecarFields,
  loadArtBible,
} from "./lib/art-bible.ts";
import {
  createImageProvider,
  createModel3DProvider,
  type ImageProvider,
  type ImageProviderKind,
  type Model3DProvider,
  type Model3DProviderKind,
  readProviderEnvConfig,
} from "./lib/asset-providers.ts";
import { isRecord, parseJsonUnknown, readString } from "./lib/json-guards.ts";

export type GenerateStage = "concept" | "mesh" | "auto";

export interface AssetBrief extends AssetSidecarMetadata {
  readonly id: string;
  readonly role: AssetRole;
  readonly prompt: string;
  readonly negativePrompt?: string;
  readonly imageProvider?: ImageProviderKind;
  readonly imageModel?: string;
  readonly model3dProvider?: Model3DProviderKind;
  readonly model3dModel?: string;
}

export interface RunBriefOptions {
  readonly briefPath: string;
  readonly stage: GenerateStage;
  readonly rawDir?: string;
  readonly artBible?: ArtBible;
  readonly imageProvider?: ImageProvider;
  readonly model3dProvider?: Model3DProvider;
  readonly skipPreview?: boolean;
}

export interface RunBriefResult {
  readonly stageExecuted: GenerateStage;
  readonly conceptPath: string;
  readonly outputPath?: string;
}

const BRIEFS_DIR = path.resolve("assets/src/briefs");
const RAW_DIR = path.resolve("assets/raw");

function asImageKind(val: unknown): ImageProviderKind | undefined {
  return val === "fal" || val === "openai-compatible" || val === "local-http" ? val : undefined;
}

function asModel3DKind(val: unknown): Model3DProviderKind | undefined {
  return val === "fal" || val === "local-http" ? val : undefined;
}

function parseOptionalProviderOverrides(
  parsed: Record<string, unknown>,
): Pick<
  AssetBrief,
  "negativePrompt" | "imageProvider" | "imageModel" | "model3dProvider" | "model3dModel"
> {
  const negativePrompt = readString(parsed, "negativePrompt");
  const imageProvider = asImageKind(parsed["imageProvider"]);
  const imageModel = readString(parsed, "imageModel");
  const model3dProvider = asModel3DKind(parsed["model3dProvider"]);
  const model3dModel = readString(parsed, "model3dModel");
  return {
    ...(negativePrompt ? { negativePrompt } : {}),
    ...(imageProvider ? { imageProvider } : {}),
    ...(imageModel ? { imageModel } : {}),
    ...(model3dProvider ? { model3dProvider } : {}),
    ...(model3dModel ? { model3dModel } : {}),
  };
}

function parseAssetBrief(rawJson: string, briefPath: string): AssetBrief {
  const parsed = parseJsonUnknown(rawJson);
  if (!isRecord(parsed)) throw new Error(`Invalid Asset Brief JSON at ${briefPath}`);
  const id = readString(parsed, "id");
  const prompt = readString(parsed, "prompt");
  if (!id || !prompt) throw new Error(`Asset Brief at ${briefPath} requires "id" and "prompt"`);
  return {
    ...extractSidecarFields(parsed),
    ...parseOptionalProviderOverrides(parsed),
    id,
    role: parsed["role"] === "level" ? "level" : "prop",
    prompt,
  };
}

async function runConceptStage(
  brief: AssetBrief,
  bible: ArtBible,
  conceptPath: string,
  provider: ImageProvider,
): Promise<void> {
  const pngBytes = await provider.generateConceptImage({
    prompt: `${bible.style.promptPrefix}, ${brief.prompt}`,
    negativePrompt: brief.negativePrompt ?? bible.style.negativePrompt,
    ...(brief.imageModel ? { model: brief.imageModel } : {}),
  });
  await mkdir(path.dirname(conceptPath), { recursive: true });
  await writeFile(conceptPath, pngBytes);
}

async function runMeshStage(
  brief: AssetBrief,
  bible: ArtBible,
  conceptPath: string,
  rawDir: string,
  provider: Model3DProvider,
): Promise<string> {
  if (!existsSync(conceptPath)) {
    throw new Error(
      `Approved concept image not found at ${conceptPath}. Run with --stage concept first, inspect the PNG, then run --stage mesh.`,
    );
  }
  const conceptPng = new Uint8Array(await readFile(conceptPath));
  const glbBytes = await provider.generateGlbFromImage({
    conceptPng,
    prompt: brief.prompt,
    ...(brief.model3dModel ? { model: brief.model3dModel } : {}),
  });
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "greyboxed-gen3d-"));
  const tmpGlb = path.join(tmpDir, "generated.glb");
  const outputPath = path.join(
    rawDir,
    brief.role === "level" ? "levels" : "props",
    brief.id,
    `${brief.id}.glb`,
  );
  try {
    await writeFile(tmpGlb, glbBytes);
    await normalizeGlbFile({
      inputPath: tmpGlb,
      outputPath,
      role: brief.role,
      metadata: brief,
      artBible: bible,
    });
    return outputPath;
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}

function resolveConceptPath(briefPath: string): string {
  return path.basename(briefPath).toLowerCase() === "brief.json"
    ? path.join(path.dirname(briefPath), "concept.png")
    : briefPath.replace(/\.json$/i, ".concept.png");
}

export async function runAssetBrief(options: RunBriefOptions): Promise<RunBriefResult> {
  const brief = parseAssetBrief(await readFile(options.briefPath, "utf8"), options.briefPath);
  const bible = options.artBible ?? (await loadArtBible());
  const envConfig = readProviderEnvConfig();
  const conceptPath = resolveConceptPath(options.briefPath);

  if (options.stage === "concept" || options.stage === "auto") {
    const imgKind =
      brief.imageProvider ?? asImageKind(process.env["ASSET_IMAGE_PROVIDER"]) ?? "fal";
    const imageProvider = options.imageProvider ?? createImageProvider(imgKind, envConfig);
    await runConceptStage(brief, bible, conceptPath, imageProvider);
    if (options.stage === "concept") return { stageExecuted: "concept", conceptPath };
  }

  const m3dKind = brief.model3dProvider ?? asModel3DKind(process.env["ASSET_3D_PROVIDER"]) ?? "fal";
  const model3dProvider = options.model3dProvider ?? createModel3DProvider(m3dKind, envConfig);
  const outputPath = await runMeshStage(
    brief,
    bible,
    conceptPath,
    options.rawDir ?? RAW_DIR,
    model3dProvider,
  );
  if (!options.skipPreview) await previewGlbAsset(outputPath);
  return { stageExecuted: options.stage, conceptPath, outputPath };
}

function resolveExplicitStage(
  argv: readonly string[],
  stageArg: string | undefined,
): GenerateStage | undefined {
  if (argv.includes("--auto")) return "auto";
  return stageArg === "concept" || stageArg === "mesh" || stageArg === "auto"
    ? stageArg
    : undefined;
}

function resolveBriefFile(target: string): string {
  if (target.endsWith(".json")) return path.resolve(target);
  const folderBrief = path.join(BRIEFS_DIR, target, "brief.json");
  return existsSync(folderBrief) ? folderBrief : path.join(BRIEFS_DIR, `${target}.json`);
}

function parseCliArgs(argv: readonly string[]): {
  readonly briefPath: string;
  readonly stage: GenerateStage;
  readonly skipPreview: boolean;
} {
  const stageFlagIdx = argv.indexOf("--stage");
  const stageArg = stageFlagIdx >= 0 ? argv[stageFlagIdx + 1] : undefined;
  const target = argv.find((arg, idx) => !arg.startsWith("-") && idx !== stageFlagIdx + 1);
  if (!target) {
    throw new Error(
      "Usage: assets:generate [--stage concept|mesh | --auto] [--no-preview] <brief>",
    );
  }
  const briefPath = resolveBriefFile(target);
  const conceptPath = resolveConceptPath(briefPath);
  const explicit = resolveExplicitStage(argv, stageArg);
  return {
    briefPath,
    stage: explicit ?? (existsSync(conceptPath) ? "mesh" : "concept"),
    skipPreview: argv.includes("--no-preview"),
  };
}

const isEntrypoint =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  const { briefPath, stage, skipPreview } = parseCliArgs(process.argv.slice(2));
  const result = await runAssetBrief({ briefPath, stage, skipPreview });
  const msg =
    result.stageExecuted === "concept"
      ? `concept written to ${path.relative(process.cwd(), result.conceptPath)}. Inspect and approve, then re-run with --stage mesh.`
      : `normalized mesh written to ${path.relative(process.cwd(), result.outputPath ?? "")}`;
  process.stdout.write(`assets:generate: ${msg}\n`);
}
