import { defineConfig } from "fallow/config";

export default defineConfig({
  entry: ["packages/app/src/bridge/simulation.worker.ts"],
  supportEntry: [
    "fallow.config.ts",
    "scripts/*.ts",
    "packages/app/src/preview-main.ts",
    "packages/app/examples/ui-sdk-main.ts",
    "packages/app/examples/camera-raycast-main.ts",
    "packages/app/examples/editor-main.ts",
    "packages/app/examples/input-showcase-main.ts",
    "packages/app/examples/input-showcase.css",
    "packages/app/examples/audio-showcase-main.ts",
    "packages/app/examples/crowd-benchmark-main.ts",
    "packages/app/examples/crowd-benchmark.worker.ts",
    "packages/app/examples/playground-replay-main.ts",
    "packages/app/examples/replay-inspector.css",
    "packages/app/examples/replay-inspector-dock.css",
    "packages/app/examples/levels/acoustic-courtyard.ts",
    "packages/app/examples/rollback-duel-main.ts",
    "packages/app/examples/rollback-duel.css",
    "packages/app/examples/levels/courtyard.ts",
    "packages/app/examples/levels/courtyard-pillars.ts",
    "packages/app/examples/levels/crowd-arena.ts",
    "packages/app/examples/levels/rollback-duel-arena.ts",
    "packages/app/examples/levels/stepping-stones.ts",
    "packages/app/examples/levels/input-obstacle-course.ts",
    "packages/app/examples/levels/replay-gauntlet.ts",
    "packages/app/src/touch-controls.css",
    "packages/app/src/ui/select-control.css",
    "packages/app/src/dev-workbench/workbench.css",
    "packages/app/src/dev-workbench/tokens.css",
    "packages/app/src/dev-workbench/theme.css",
    "packages/app/src/dev-workbench/controls.css",
    "packages/app/src/dev-workbench/panels.css",
    "packages/app/src/dev-workbench/layouts.css",
    "packages/app/src/dev-workbench/dialogs.css",
    "packages/app/src/dev-workbench/hidable-island.css",
    "packages/app/src/dev-workbench/workbench-view.css",
    "playwright.config.ts",
    "playwright.visual.config.ts",
    "vitest.config.ts",
    "stryker.config.mjs",
    "packages/app/vite.config.ts",
  ],
  ignorePatterns: [".stryker-tmp/**", ".worktrees/**"],
  // Invoked as a CLI binary by scripts/verify-packages.ts (`pnpm exec attw`).
  ignoreDependencies: ["@arethetypeswrong/cli"],
  duplication: {
    enabled: true,
    minTokens: 50,
    minLines: 5,
    minOccurrences: 2,
  },
  health: {
    maxFileLines: 250,
  },
  bannedDependencies: {
    three: {
      reason: "Only render-three may depend on three.js.",
      allowWorkspaces: ["@greyboxed/render-three"],
    },
    "@dimforge/rapier3d-deterministic-compat": {
      reason: "Only sim may depend on Rapier.",
      allowWorkspaces: ["@greyboxed/sim"],
    },
  },
  boundaries: {
    zones: [
      {
        name: "contracts",
        patterns: ["packages/contracts/src/**"],
        publicFiles: ["packages/contracts/src/index.ts"],
      },
      {
        name: "sim",
        patterns: ["packages/sim/src/**"],
        publicFiles: ["packages/sim/src/index.ts"],
      },
      {
        name: "render-three",
        patterns: ["packages/render-three/src/**"],
        publicFiles: ["packages/render-three/src/index.ts"],
      },
      {
        name: "app",
        patterns: ["packages/app/src/**"],
      },
      {
        name: "examples",
        patterns: ["packages/app/examples/**"],
      },
    ],
    rules: [
      { from: "contracts", allow: [] },
      { from: "sim", allow: ["contracts"] },
      { from: "render-three", allow: ["contracts"] },
      {
        from: "app",
        allow: ["contracts", "sim", "render-three"],
      },
      {
        from: "examples",
        allow: ["contracts", "sim", "render-three", "app"],
      },
    ],
  },
});
