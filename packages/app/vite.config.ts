import { readdirSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";

/**
 * Discovers `index.html` and, when `examples/` exists, any `examples/*.html` entry points
 * emitted under `examples/<stem>`. Explicitly excludes `preview.html` and root-level extras.
 */
export function resolveAppHtmlInputs(appDir: string): Record<string, string> {
  const entries = readdirSync(appDir, { withFileTypes: true });
  const fileNames = new Set(entries.filter((entry) => entry.isFile()).map((entry) => entry.name));

  if (!fileNames.has("index.html")) {
    throw new Error(`Missing required entry HTML file: ${path.join(appDir, "index.html")}`);
  }

  const inputs: Record<string, string> = {
    index: path.join(appDir, "index.html"),
  };

  const hasExamplesDir = entries.some((entry) => entry.isDirectory() && entry.name === "examples");
  if (!hasExamplesDir) {
    return inputs;
  }

  const examplesDir = path.join(appDir, "examples");
  const examplePages = readdirSync(examplesDir, { withFileTypes: true })
    .filter(
      (entry) => entry.isFile() && entry.name.endsWith(".html") && entry.name !== "preview.html",
    )
    .map((entry) => entry.name)
    .toSorted();

  for (const fileName of examplePages) {
    const stem = path.basename(fileName, ".html");
    inputs[`examples/${stem}`] = path.join(examplesDir, fileName);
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
