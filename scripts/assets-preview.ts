import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { type Browser, chromium } from "@playwright/test";
import { MeshoptDecoder } from "meshoptimizer";
import { normalizeConcurrency, runWithConcurrency } from "./lib/concurrency.ts";
import { inspectDocument } from "./lib/gltf-geometry.ts";
import { startPreviewServer } from "./lib/vite-preview-server.ts";

const RAW_DIR = path.resolve("assets/raw");
const FALLBACK_PREVIEWS_DIR = path.resolve("assets/.previews");
const DEFAULT_PREVIEW_CONCURRENCY = 2;

export interface PreviewReceipt {
  readonly assetPath: string;
  readonly sourceSha256: string;
  readonly previewPng: string;
  readonly boundsMeters: {
    readonly width: number;
    readonly height: number;
    readonly depth: number;
  } | null;
  readonly pivotMinYMeters: number | null;
  readonly visualTriangles: number;
  readonly colliderTriangles: number;
  readonly drawCalls: number;
  readonly materialCount: number;
  readonly textureCount: number;
  readonly maxTextureSize: number;
  readonly colliderNodes: readonly string[];
  readonly spawnNodes: readonly string[];
  readonly nonBlankPixelCoverage: number;
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function resolvePreviewOutputs(absGlb: string): {
  readonly pngPath: string;
  readonly receiptPath: string;
} {
  const relToRaw = path.relative(RAW_DIR, absGlb);
  const insideRaw = !relToRaw.startsWith("..") && !path.isAbsolute(relToRaw);
  if (insideRaw) {
    const dir = path.dirname(absGlb);
    return {
      pngPath: path.join(dir, "preview.png"),
      receiptPath: path.join(dir, "preview.receipt.json"),
    };
  }
  const stem = path
    .relative(process.cwd(), absGlb)
    .replace(/\.glb$/i, "")
    .replace(/[^a-zA-Z0-9_-]/g, "_");
  return {
    pngPath: path.join(FALLBACK_PREVIEWS_DIR, `${stem}.png`),
    receiptPath: path.join(FALLBACK_PREVIEWS_DIR, `${stem}.receipt.json`),
  };
}

async function captureContactSheet(
  browser: Browser,
  baseUrl: string,
  glbBytes: Buffer,
  pngPath: string,
): Promise<number> {
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
  try {
    await page.route(
      (url) => url.pathname === "/__preview_asset__.glb",
      async (route) => {
        await route.fulfill({ status: 200, contentType: "model/gltf-binary", body: glbBytes });
      },
    );
    await page.goto(`${baseUrl}/preview.html?asset=/__preview_asset__.glb`, {
      waitUntil: "networkidle",
    });
    await page.waitForFunction(
      () => {
        const win = window as Window & {
          greyboxedPreviewResult?: unknown;
          greyboxedPreviewError?: string;
        };
        return Boolean(win.greyboxedPreviewResult || win.greyboxedPreviewError);
      },
      { timeout: 15000 },
    );

    const previewError = await page.evaluate(() => {
      const win = window as Window & { greyboxedPreviewError?: string };
      return win.greyboxedPreviewError;
    });
    if (previewError) throw new Error(`Preview render failed: ${previewError}`);

    const telemetry = await page.evaluate(() => {
      const win = window as Window & {
        greyboxedPreviewResult?: { nonBlankPixelCoverage: number };
      };
      return win.greyboxedPreviewResult ?? { nonBlankPixelCoverage: 0 };
    });

    await page.locator("#preview-wrap").screenshot({ path: pngPath });
    return telemetry.nonBlankPixelCoverage;
  } finally {
    await page.close();
  }
}

async function renderAssetPreview(
  browser: Browser,
  baseUrl: string,
  glbPath: string,
): Promise<PreviewReceipt> {
  const absGlb = path.resolve(glbPath);
  const glbBytes = await readFile(absGlb);
  const sourceSha256 = sha256Hex(glbBytes);

  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  const doc = await io.readBinary(new Uint8Array(glbBytes));
  const metrics = inspectDocument(doc);

  const { pngPath, receiptPath } = resolvePreviewOutputs(absGlb);
  await mkdir(path.dirname(pngPath), { recursive: true });

  const coverage = await captureContactSheet(browser, baseUrl, glbBytes, pngPath);
  const receipt: PreviewReceipt = {
    assetPath: path.relative(process.cwd(), absGlb).split(path.sep).join("/"),
    sourceSha256,
    previewPng: path.relative(process.cwd(), pngPath).split(path.sep).join("/"),
    boundsMeters: metrics.bounds
      ? {
          width: Number(metrics.bounds.size.x.toFixed(4)),
          height: Number(metrics.bounds.size.y.toFixed(4)),
          depth: Number(metrics.bounds.size.z.toFixed(4)),
        }
      : null,
    pivotMinYMeters: metrics.bounds ? Number(metrics.bounds.min.y.toFixed(4)) : null,
    visualTriangles: metrics.visualTriangles,
    colliderTriangles: metrics.colliderTriangles,
    drawCalls: metrics.visualDrawCalls,
    materialCount: metrics.materialCount,
    textureCount: metrics.textureCount,
    maxTextureSize: metrics.maxTextureSize,
    colliderNodes: metrics.colliderNodes,
    spawnNodes: metrics.spawnNodes,
    nonBlankPixelCoverage: Number(coverage.toFixed(4)),
  };
  await writeFile(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, "utf8");
  return receipt;
}

export async function previewGlbAssets(
  glbPaths: readonly string[],
  options?: { readonly concurrency?: number },
): Promise<PreviewReceipt[]> {
  const concurrency = normalizeConcurrency(options?.concurrency ?? DEFAULT_PREVIEW_CONCURRENCY);
  if (glbPaths.length === 0) {
    return [];
  }

  await MeshoptDecoder.ready;
  const server = await startPreviewServer();

  try {
    const browser = await chromium.launch({
      headless: true,
      args: ["--use-gl=angle", "--use-angle=swiftshader"],
    });
    try {
      return await runWithConcurrency(glbPaths, concurrency, (glbPath) =>
        renderAssetPreview(browser, server.baseUrl, glbPath),
      );
    } finally {
      await browser.close();
    }
  } finally {
    server.stop();
  }
}

export async function previewGlbAsset(glbPath: string): Promise<PreviewReceipt> {
  const [receipt] = await previewGlbAssets([glbPath]);
  if (!receipt) {
    throw new Error(`Preview did not produce a receipt for ${glbPath}`);
  }
  return receipt;
}

const isEntrypoint =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  const target = process.argv[2];
  if (!target) {
    throw new Error("Usage: assets:preview <path.glb>");
  }
  const receipt = await previewGlbAsset(target);
  process.stdout.write(
    `assets:preview: ${receipt.previewPng} (tris=${receipt.visualTriangles}, coverage=${(receipt.nonBlankPixelCoverage * 100).toFixed(1)}%)\n`,
  );
}
