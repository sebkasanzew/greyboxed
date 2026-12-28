import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { chromium } from "@playwright/test";
import { MeshoptDecoder } from "meshoptimizer";
import { inspectDocument } from "./lib/gltf-geometry.ts";

const RAW_DIR = path.resolve("assets/raw");
const FALLBACK_PREVIEWS_DIR = path.resolve("assets/.previews");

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

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        reject(new Error("Failed to allocate port"));
        return;
      }
      const { port } = addr;
      server.close(() => resolve(port));
    });
    server.on("error", reject);
  });
}

async function waitForServer(url: string, deadline = Date.now() + 15000): Promise<void> {
  try {
    const res = await fetch(url);
    if (res.ok) return;
  } catch {
    // retry until ready
  }
  if (Date.now() >= deadline) {
    throw new Error(`Timed out waiting for Vite preview server at ${url}`);
  }
  await new Promise((r) => setTimeout(r, 200));
  return waitForServer(url, deadline);
}

async function captureContactSheet(
  baseUrl: string,
  glbBytes: Buffer,
  pngPath: string,
): Promise<number> {
  const browser = await chromium.launch({
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader"],
  });
  try {
    await waitForServer(`${baseUrl}/preview.html`);
    const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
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
    await browser.close();
  }
}

export async function previewGlbAsset(glbPath: string): Promise<PreviewReceipt> {
  const absGlb = path.resolve(glbPath);
  const glbBytes = await readFile(absGlb);
  const sourceSha256 = sha256Hex(glbBytes);

  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  const doc = await io.readBinary(new Uint8Array(glbBytes));
  const metrics = inspectDocument(doc);

  const { pngPath, receiptPath } = resolvePreviewOutputs(absGlb);
  await mkdir(path.dirname(pngPath), { recursive: true });

  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const vite = spawn(
    "pnpm",
    [
      "--filter",
      "@greyboxed/app",
      "exec",
      "vite",
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
      "--strictPort",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );

  try {
    const coverage = await captureContactSheet(baseUrl, glbBytes, pngPath);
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
  } finally {
    vite.kill("SIGTERM");
  }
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
