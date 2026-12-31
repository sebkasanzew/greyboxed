import { expect, type Page, test } from "@playwright/test";

interface SpikeStateSnapshot {
  readonly tick: number;
  readonly maxTick: number;
  readonly firstDivergentTick: number | null;
  readonly hashA: string;
  readonly hashB: string;
  readonly status: "MATCH" | "DIVERGED" | "SOLO";
  readonly metrics: {
    readonly fullBuildMs: number;
    readonly perTickStepMs: number;
    readonly snapshotJsonBytesPerTick: number;
    readonly keyframeSeekMs: number;
  };
}

declare global {
  interface Window {
    __REPLAY_SPIKE_STATE__?: SpikeStateSnapshot;
  }
}

function readSpikeState(page: Page): Promise<SpikeStateSnapshot | undefined> {
  return page.evaluate(() => window["__REPLAY_SPIKE_STATE__"]);
}

async function expectSpikeStatus(
  page: Page,
  expectedTick: number,
  expectedStatus: "MATCH" | "DIVERGED",
): Promise<SpikeStateSnapshot | undefined> {
  const state = await readSpikeState(page);
  expect(state?.tick).toBe(expectedTick);
  expect(state?.status).toBe(expectedStatus);
  expect(state?.hashA === state?.hashB).toBe(expectedStatus === "MATCH");
  await expect(page.getByTestId("replay-status")).toHaveText(expectedStatus);
  return state;
}

async function scrubAndExpect(
  page: Page,
  targetTick: number,
  expectedStatus: "MATCH" | "DIVERGED",
): Promise<void> {
  const scrubber = page.getByTestId("replay-scrubber");
  await scrubber.fill(String(targetTick));
  await scrubber.dispatchEvent("input");
  await expectSpikeStatus(page, targetTick, expectedStatus);
}

test("replay inspector demo diverges at tick 75, scrubs cleanly, and logs empirical metrics", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  await page.goto("/playground-replay.html");

  const canvas = page.getByTestId("replay-canvas");
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(100);
  expect(box?.height ?? 0).toBeGreaterThan(100);

  await expect
    .poll(async () => (await readSpikeState(page)) !== undefined, { timeout: 15_000 })
    .toBe(true);

  const initialState = await expectSpikeStatus(page, 0, "MATCH");
  expect(initialState?.firstDivergentTick).toBe(75);
  expect(initialState?.maxTick).toBe(180);

  await page.getByTestId("btn-jump-divergence").click();
  await expectSpikeStatus(page, 75, "DIVERGED");

  await scrubAndExpect(page, 0, "MATCH");
  await scrubAndExpect(page, 74, "MATCH");
  await scrubAndExpect(page, 75, "DIVERGED");

  console.log("REPLAY_SPIKE_METRICS", JSON.stringify(initialState?.metrics ?? {}));
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
