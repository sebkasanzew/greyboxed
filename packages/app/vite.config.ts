import { defineConfig } from "vite";

export default defineConfig({
  build: {
    target: "es2023",
    // Vite's single global limit is replaced by per-chunk budgets in
    // scripts/check-bundle-budget.mjs (the Rapier chunk embeds its WASM binary).
    chunkSizeWarningLimit: Number.POSITIVE_INFINITY,
  },
  worker: {
    format: "es",
  },
  server: {
    port: 5173,
  },
});
