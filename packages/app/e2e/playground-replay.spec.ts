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

  await page.goto("/examples/replay-inspector.html");

  const backGame = page.getByTestId("link-back-game");
  await expect(backGame).toBeVisible();
  await expect(backGame).toHaveAttribute("href", "/");
  const backWorkbench = page.getByTestId("link-back-workbench");
  await expect(backWorkbench).toBeVisible();
  await expect(backWorkbench).toHaveAttribute("href", "/?dev=1");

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

test("dev workbench Replay popover records, downloads, reloads, plays back, and hands off to Ghost Diff", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  await page.goto("/?dev=1");
  await expect(page.getByTestId("workbench-root")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("island-inspector-body")).toBeVisible();

  await page.getByTestId("btn-replay-popover").click();
  const popover = page.getByTestId("replay-popover-content");
  await expect(popover).toBeVisible();
  await expect(popover.getByTestId("replay-status-readout")).toHaveText("Idle");

  await popover.getByTestId("btn-replay-gauntlet").click();
  await expect(page.getByTestId("select-level-trigger")).toContainText("Replay Gauntlet");

  await popover.getByTestId("btn-replay-record").click();
  await expect(page.getByTestId("island-status-body")).toBeVisible();
  await expect
    .poll(
      async () => {
        const text = await popover.getByTestId("replay-status-readout").textContent();
        const match = /Recording · (\d+) ticks/.exec(text ?? "");
        return Number(match?.[1] ?? 0);
      },
      { timeout: 10_000 },
    )
    .toBeGreaterThan(2);

  await popover.getByTestId("btn-replay-record").click();
  await expect(popover.getByTestId("replay-status-readout")).toContainText(/Recorded · \d+ ticks/);
  await expect(popover.getByTestId("replay-status-readout")).toContainText(/#[0-9a-f]{8}/);

  const downloadPromise = page.waitForEvent("download");
  await popover.getByTestId("btn-replay-download").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("replay-gauntlet.replay.json");
  const downloadPath = await download.path();
  expect(downloadPath).not.toBeNull();
  const recordedText = (await popover.getByTestId("replay-status-readout").textContent()) ?? "";
  const recordedTicks = Number(/Recorded · (\d+) ticks/.exec(recordedText)?.[1] ?? 0);
  expect(recordedTicks).toBeGreaterThan(2);

  await page.getByTestId("select-level-trigger").click();
  await page.getByTestId("select-level-option-stepping-stones").click();
  await expect(page.getByTestId("select-level-trigger")).toContainText("stepping-stones");
  await page.getByTestId("btn-mode-inspect").click();
  await expect(page.getByTestId("island-inspector-body")).toBeVisible();

  await page.getByTestId("btn-replay-popover").click();
  await expect(popover).toBeVisible();
  if (downloadPath !== null) {
    await popover.getByTestId("input-import-replay").setInputFiles(downloadPath);
  }
  await expect(page.getByTestId("select-level-trigger")).toContainText("Replay Gauntlet");
  await expect(popover.getByTestId("replay-status-readout")).toContainText(
    `Recorded · ${String(recordedTicks)} ticks`,
  );

  await popover.getByTestId("btn-replay-play").click();
  await expect(page.getByTestId("island-status-body")).toBeVisible();
  await expect
    .poll(async () => (await popover.getByTestId("replay-status-readout").textContent()) ?? "", {
      timeout: 10_000,
    })
    .toMatch(/Recorded · \d+ ticks|Playing · \d+\/\d+/);

  await popover.getByTestId("link-replay-ghost-diff").click();
  await page.waitForURL("**/examples/replay-inspector.html");
  await expect
    .poll(async () => (await readSpikeState(page))?.status, { timeout: 15_000 })
    .toBe("SOLO");
  expect((await readSpikeState(page))?.maxTick).toBe(recordedTicks);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
