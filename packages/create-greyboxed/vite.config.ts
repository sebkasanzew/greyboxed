import path from "node:path";
import { defineConfig } from "vite";

const EXTERNAL_LIST = ["ink", "react", "react/jsx-runtime", "@greyboxed/guardrails"];

export default defineConfig({
  build: {
    target: "es2023",
    outDir: "dist",
    emptyOutDir: true,
    minify: false,
    lib: { entry: { index: path.resolve(import.meta.dirname, "src/index.ts") }, formats: ["es"] },
    rolldownOptions: {
      external: (id) =>
        id.startsWith("node:") || EXTERNAL_LIST.some((p) => id === p || id.startsWith(`${p}/`)),
      output: { entryFileNames: "[name].js", chunkFileNames: "chunks/[name]-[hash].js" },
    },
  },
});
