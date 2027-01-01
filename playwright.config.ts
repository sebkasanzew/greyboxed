import { createHash } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

const isCi = Boolean(process.env["CI"]);
const reuseExistingServer = !isCi && process.env["E2E_REUSE_SERVER"] === "1";

// Deterministic per-worktree port pair in 4200..5099 (avoids Vite's default 5173)
// so Playwright's runner and worker processes agree on ports without colliding
// across concurrent worktrees.
const worktreeSlot = createHash("sha256").update(process.cwd()).digest().readUInt16BE(0) % 450;
const localPort = Number(process.env["E2E_LOCAL_PORT"] ?? 4200 + worktreeSlot * 2);
const workerPort = Number(process.env["E2E_WORKER_PORT"] ?? localPort + 1);

const chromiumLaunchOptions = {
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
};

export default defineConfig({
  testDir: "packages/app/e2e",
  timeout: isCi ? 60_000 : 30_000,
  fullyParallel: false,
  ...(isCi ? { workers: 1 } : {}),
  retries: isCi ? 1 : 0,
  reporter: "dot",
  use: {
    launchOptions: chromiumLaunchOptions,
  },
  projects: [
    {
      name: "chromium-local",
      use: {
        ...devices["Desktop Chrome"],
        baseURL: `http://127.0.0.1:${localPort}`,
      },
    },
    {
      name: "chromium-worker",
      use: {
        ...devices["Desktop Chrome"],
        baseURL: `http://127.0.0.1:${workerPort}`,
      },
    },
  ],
  webServer: [
    {
      command: `pnpm --filter @greyboxed/app dev --host 127.0.0.1 --port ${localPort} --strictPort --bypass-lock`,
      url: `http://127.0.0.1:${localPort}`,
      reuseExistingServer,
      env: {
        VITE_SIM_RUNTIME: "local",
      },
    },
    {
      command: `pnpm --filter @greyboxed/app dev --host 127.0.0.1 --port ${workerPort} --strictPort --bypass-lock`,
      url: `http://127.0.0.1:${workerPort}`,
      reuseExistingServer,
      env: {
        VITE_SIM_RUNTIME: "worker",
      },
    },
  ],
});
