import { expect, test } from "@playwright/test";

interface VerificationRow {
  readonly rttMs: number;
  readonly jitterMs: number;
  readonly inputDelayTicks: number;
  readonly tick: number;
  readonly confirmedTick: number;
  readonly rollbackCount: number;
  readonly totalRollbackTicks: number;
  readonly maxRollbackDepth: number;
  readonly avgRollbackMs: number;
  readonly bytesPerSnapshot: number;
  readonly desyncCount: number;
  readonly maxOracleErrorMeters: number;
  readonly stallTicks: number;
  readonly maxAbsCoordMeters: number;
  readonly minYMeters: number;
  readonly stayedInBounds: boolean;
}

interface LiveDuelState {
  readonly tick: number;
  readonly desyncCount: number;
  readonly maxAbsCoordMeters: number;
  readonly minYMeters: number;
  readonly stayedInBounds: boolean;
}

declare global {
  interface Window {
    __ROLLBACK_DUEL_RESULTS__?: readonly VerificationRow[];
    __ROLLBACK_DUEL_STATE__?: LiveDuelState;
  }
}

const ARENA_HALF_EXTENT = 8.5;

function assertVerificationResults(results: readonly VerificationRow[]): void {
  expect(results).toHaveLength(5);
  for (const rtt of [60, 120, 200]) {
    const match = results.find(
      (row) => row.rttMs === rtt && row.jitterMs === 20 && row.inputDelayTicks === 1,
    );
    expect(match?.desyncCount).toBe(0);
    expect(match?.bytesPerSnapshot ?? 0).toBeGreaterThan(100);
    expect(match?.stayedInBounds).toBe(true);
  }
  for (const row of results) {
    expect(row.desyncCount).toBe(0);
    expect(row.avgRollbackMs).toBeLessThan(15);
    expect(row.stayedInBounds).toBe(true);
    expect(row.maxAbsCoordMeters).toBeLessThanOrEqual(ARENA_HALF_EXTENT);
    expect(row.minYMeters).toBeGreaterThanOrEqual(0);
  }
}

test("verifies GGPO rollback duel, back navigation, and arena bounds with zero errors", async ({
  page,
}, testInfo) => {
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

  await page.goto("/examples/");
  const card = page.locator('a[href="/examples/rollback-duel.html"]');
  await expect(card).toBeVisible();
  await card.click();

  await expect(page).toHaveURL(/\/examples\/rollback-duel\.html$/);
  await expect(page.getByTestId("back-to-game")).toHaveAttribute("href", "/");
  await expect(page.getByTestId("back-to-workbench")).toHaveAttribute("href", "/?dev=1");

  const canvas = page.getByTestId("netcode-canvas");
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(200);
  expect(box?.height ?? 0).toBeGreaterThan(200);

  await expect(page.getByTestId("btn-verify")).toBeEnabled();
  await page.getByTestId("btn-verify").click();
  await page.waitForFunction(() => Array.isArray(window["__ROLLBACK_DUEL_RESULTS__"]), undefined, {
    timeout: 45_000,
  });

  const results = await page.evaluate(() => window["__ROLLBACK_DUEL_RESULTS__"] ?? []);
  process.stdout.write(
    `\nROLLBACK_DUEL_RESULTS [${testInfo.project.name}]: ${JSON.stringify(results)}\n`,
  );
  assertVerificationResults(results);
  await expect(page.getByTestId("verify-output").locator("tbody tr")).toHaveCount(5);

  const live = await page.evaluate(() => window["__ROLLBACK_DUEL_STATE__"]);
  expect(live?.desyncCount).toBe(0);
  expect(live?.stayedInBounds).toBe(true);
  expect(live?.maxAbsCoordMeters ?? ARENA_HALF_EXTENT + 1).toBeLessThanOrEqual(ARENA_HALF_EXTENT);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
