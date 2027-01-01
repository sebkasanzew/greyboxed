import { expect, test } from "@playwright/test";

interface SpikeRow {
  readonly mode: "rollback" | "naive-predict" | "lockstep";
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
}

declare global {
  interface Window {
    __NETCODE_SPIKE_RESULTS__?: readonly SpikeRow[];
  }
}

function assertRollbackRows(results: readonly SpikeRow[]): void {
  const rollbackRows = results.filter((row) => row.mode === "rollback");
  expect(rollbackRows.length).toBeGreaterThanOrEqual(3);
  for (const rtt of [60, 120, 200]) {
    const match = rollbackRows.find(
      (row) => row.rttMs === rtt && row.jitterMs === 20 && row.inputDelayTicks === 1,
    );
    expect(match?.desyncCount).toBe(0);
    expect(match?.bytesPerSnapshot ?? 0).toBeGreaterThan(100);
  }
  for (const row of rollbackRows) {
    expect(row.desyncCount).toBe(0);
    expect(row.avgRollbackMs).toBeLessThan(15);
  }
}

function assertMatrixResults(results: readonly SpikeRow[]): void {
  expect(results.length).toBe(9);
  assertRollbackRows(results);
  const naiveRows = results.filter((row) => row.mode === "naive-predict");
  expect(naiveRows.length).toBeGreaterThanOrEqual(3);
  for (const row of naiveRows) {
    expect(row.desyncCount).toBeGreaterThan(0);
  }
  const lockstepRow = results.find((row) => row.mode === "lockstep");
  expect(lockstepRow?.desyncCount).toBe(0);
  expect(lockstepRow?.stallTicks ?? 0).toBeGreaterThan(0);
}

test("runs automated latency matrix with zero rollback desyncs and zero runtime errors", async ({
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

  await page.goto("/examples/rollback-duel.html");
  const canvas = page.getByTestId("netcode-canvas");
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(200);
  expect(box?.height ?? 0).toBeGreaterThan(200);

  await expect(page.getByTestId("btn-matrix")).toBeEnabled();
  await page.getByTestId("btn-matrix").click();
  await page.waitForFunction(() => Array.isArray(window["__NETCODE_SPIKE_RESULTS__"]), undefined, {
    timeout: 30_000,
  });

  const results = await page.evaluate(() => window["__NETCODE_SPIKE_RESULTS__"] ?? []);
  process.stdout.write(
    `\nNETCODE_SPIKE_RESULTS [${testInfo.project.name}]: ${JSON.stringify(results)}\n`,
  );
  assertMatrixResults(results);
  await expect(page.getByTestId("matrix-output").locator("tbody tr")).toHaveCount(9);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
