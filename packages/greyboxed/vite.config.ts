import path from "node:path";
import { defineConfig } from "vite";

const EXTERNAL_PACKAGES = [
  "zod",
  "three",
  "stats-gl",
  "vite",
  "@dimforge/rapier3d-deterministic-compat",
  "@ui-sdk/core",
  "@ui-sdk/web",
  "@gltf-transform/core",
] as const;

const ENTRY_FILES = {
  index: path.resolve(import.meta.dirname, "src/index.ts"),
  contracts: path.resolve(import.meta.dirname, "src/contracts.ts"),
  sim: path.resolve(import.meta.dirname, "src/sim.ts"),
  "render-three": path.resolve(import.meta.dirname, "src/render-three.ts"),
  runtime: path.resolve(import.meta.dirname, "src/runtime.ts"),
  ui: path.resolve(import.meta.dirname, "src/ui.ts"),
  workbench: path.resolve(import.meta.dirname, "src/workbench.ts"),
  testing: path.resolve(import.meta.dirname, "src/testing.ts"),
  vite: path.resolve(import.meta.dirname, "src/vite.ts"),
} as const;

function isExternalSpecifier(specifier: string): boolean {
  if (specifier.startsWith("node:")) {
    return true;
  }
  return EXTERNAL_PACKAGES.some((pkg) => specifier === pkg || specifier.startsWith(`${pkg}/`));
}

export default defineConfig({
  base: "./",
  build: {
    target: "es2023",
    outDir: "dist",
    emptyOutDir: true,
    minify: false,
    cssCodeSplit: true,
    lib: {
      entry: ENTRY_FILES,
      formats: ["es"],
    },
    rolldownOptions: {
      external: isExternalSpecifier,
      output: {
        entryFileNames: "[name].js",
        chunkFileNames: "chunks/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
  },
});
