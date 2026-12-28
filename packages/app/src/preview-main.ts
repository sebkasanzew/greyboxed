import { type PreviewRenderTelemetry, renderAssetContactSheet } from "@greyboxed/render-three";

declare global {
  interface Window {
    greyboxedPreviewResult?: PreviewRenderTelemetry;
    greyboxedPreviewError?: string;
  }
}

async function runPreview(canvas: HTMLCanvasElement, assetUrl: string): Promise<void> {
  try {
    window.greyboxedPreviewResult = await renderAssetContactSheet(canvas, assetUrl);
  } catch (error: unknown) {
    window.greyboxedPreviewError = error instanceof Error ? error.message : String(error);
  }
}

const assetUrl = new URLSearchParams(window.location.search).get("asset");
const canvas = document.querySelector<HTMLCanvasElement>("#preview-canvas");
if (assetUrl && canvas) {
  void runPreview(canvas, assetUrl);
} else {
  window.greyboxedPreviewError = "Missing ?asset= query param or #preview-canvas";
}
