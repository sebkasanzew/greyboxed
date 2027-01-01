import { createHash } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

const isCi = Boolean(process.env["CI"]);
const reuseExistingServer = !isCi && process.env["VISUAL_REUSE_SERVER"] === "1";

// Deterministic per-worktree port in 5200..6099 (separate from Vite's 5173 and
// E2E's 4200..5099) so visual checks never collide across concurrent worktrees.
const worktreeSlot = createHash("sha256").update(process.cwd()).digest().readUInt16BE(0) % 450;
const visualPort = Number(process.env["E2E_VISUAL_LOCAL_PORT"] ?? 5200 + worktreeSlot * 2);

const swiftShaderArgs = [
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
];

export default defineConfig({
  testDir: "packages/app/e2e-visual",
  snapshotPathTemplate: "{testDir}/__screenshots__/{arg}-{platform}{ext}",
  timeout: isCi ? 60_000 : 30_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["dot"], ["html", { open: "never" }]],
  expect: {
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.015,
      animations: "disabled",
    },
  },
  use: {
    launchOptions: { args: swiftShaderArgs },
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  },
  projects: [
    {
      name: "chromium-local",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 720 },
        deviceScaleFactor: 1,
        baseURL: `http://127.0.0.1:${visualPort}`,
      },
    },
  ],
  webServer: [
    {
      command: `pnpm --filter @greyboxed/app dev --host 127.0.0.1 --port ${visualPort} --strictPort --bypass-lock`,
      url: `http://127.0.0.1:${visualPort}`,
      reuseExistingServer,
      env: {
        VITE_SIM_RUNTIME: "local",
      },
    },
  ],
});
