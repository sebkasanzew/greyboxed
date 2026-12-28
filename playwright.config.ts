import { defineConfig, devices } from "@playwright/test";

const isCi = Boolean(process.env["CI"]);

const chromiumLaunchOptions = {
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
};

export default defineConfig({
  testDir: "packages/app/e2e",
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
        baseURL: "http://127.0.0.1:4173",
      },
    },
    {
      name: "chromium-worker",
      use: {
        ...devices["Desktop Chrome"],
        baseURL: "http://127.0.0.1:4174",
      },
    },
  ],
  webServer: [
    {
      command:
        "pnpm --filter @greyboxed/app dev --host 127.0.0.1 --port 4173 --strictPort --bypass-lock",
      url: "http://127.0.0.1:4173",
      reuseExistingServer: !isCi,
      env: {
        VITE_SIM_RUNTIME: "local",
      },
    },
    {
      command:
        "pnpm --filter @greyboxed/app dev --host 127.0.0.1 --port 4174 --strictPort --bypass-lock",
      url: "http://127.0.0.1:4174",
      reuseExistingServer: !isCi,
      env: {
        VITE_SIM_RUNTIME: "worker",
      },
    },
  ],
});
