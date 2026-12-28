export default {
  packageManager: "pnpm",
  plugins: ["@stryker-mutator/vitest-runner"],
  testRunner: "vitest",
  vitest: {
    configFile: "vitest.config.ts",
  },
  mutate: [
    "packages/sim/src/**/*.ts",
    "packages/physics-rapier/src/**/*.ts",
    "packages/view-model/src/**/*.ts",
    "!packages/*/src/index.ts",
    "!packages/physics-rapier/src/rapier-runtime.ts",
  ],
  coverageAnalysis: "perTest",
  ignorePatterns: [".agents", ".claude", ".fallow", "assets", "docs"],
  incrementalFile: "reports/stryker-incremental.json",
  reporters: ["clear-text", "progress"],
  tempDirName: ".stryker-tmp",
  thresholds: {
    high: 95,
    low: 90,
    break: 90,
  },
};
