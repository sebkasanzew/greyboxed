import { readdirSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";

const PLAYGROUND_HTML_PATTERN = /^playground-.+\.html$/;

/**
 * Discovers `index.html` and any `playground-*.html` entry points in `appDir`.
 * Explicitly excludes `preview.html` (used only by local headless asset previews).
 */
export function resolveAppHtmlInputs(appDir: string): Record<string, string> {
  const fileNames = new Set(
    readdirSync(appDir, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name),
  );

  if (!fileNames.has("index.html")) {
    throw new Error(`Missing required entry HTML file: ${path.join(appDir, "index.html")}`);
  }

  const inputs: Record<string, string> = {
    index: path.join(appDir, "index.html"),
  };

  const playgrounds = [...fileNames]
    .filter((name) => PLAYGROUND_HTML_PATTERN.test(name))
    .toSorted();

  for (const fileName of playgrounds) {
    inputs[path.basename(fileName, ".html")] = path.join(appDir, fileName);
  }

  return inputs;
}

export default defineConfig({
  build: {
    target: "es2023",
    // Vite's single global limit is replaced by per-chunk budgets in
    // scripts/check-bundle-budget.ts (the Rapier chunk embeds its WASM binary).
    chunkSizeWarningLimit: Number.POSITIVE_INFINITY,
    rolldownOptions: {
      input: resolveAppHtmlInputs(import.meta.dirname),
      output: {
        codeSplitting: {
          groups: [
            {
              name: "rapier-runtime",
              test: /@dimforge\/rapier3d-deterministic-compat/,
            },
          ],
        },
      },
    },
  },
  worker: {
    format: "es",
  },
  server: {
    port: 5173,
  },
  optimizeDeps: {
    include: [
      "@ui-sdk/web/button",
      "@ui-sdk/web/collapsible",
      "@ui-sdk/web/dialog",
      "@ui-sdk/web/drawer",
      "@ui-sdk/web/popover",
      "@ui-sdk/web/segmented-control",
      "@ui-sdk/web/select",
      "@ui-sdk/web/switch",
      "@ui-sdk/web/tabs",
      "@ui-sdk/web/agent",
      "@gltf-transform/core",
    ],
  },
});
