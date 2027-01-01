import { expect, test } from "@playwright/test";

interface CrowdBenchmarkStatsSnapshot {
  readonly entityCount: number;
  readonly frameCount: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly transferredBytes: number;
  readonly poolAllocsAfterWarmup: number;
}

function readProp(record: object, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(record, key);
  return descriptor === undefined ? undefined : descriptor.value;
}

function parseBenchmarkStats(value: unknown): CrowdBenchmarkStatsSnapshot {
  if (typeof value !== "object" || value === null) {
    throw new Error("Missing crowdBenchmarkStats");
  }
  const entityCount = readProp(value, "entityCount");
  const frameCount = readProp(value, "frameCount");
  const drawCalls = readProp(value, "drawCalls");
  const triangles = readProp(value, "triangles");
  const transferredBytes = readProp(value, "transferredBytes");
  const poolAllocsAfterWarmup = readProp(value, "poolAllocsAfterWarmup");

  if (
    typeof entityCount !== "number" ||
    typeof frameCount !== "number" ||
    typeof drawCalls !== "number" ||
    typeof triangles !== "number" ||
    typeof transferredBytes !== "number" ||
    typeof poolAllocsAfterWarmup !== "number"
  ) {
    throw new Error("Invalid crowdBenchmarkStats shape");
  }
  return { entityCount, frameCount, drawCalls, triangles, transferredBytes, poolAllocsAfterWarmup };
}

test("renders 2000 instanced entities with transferable buffers in <= 5 draw calls", async ({
  page,
}) => {
  test.setTimeout(60_000);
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
  const card = page.locator('a[href="/examples/crowd-benchmark.html"]');
  await expect(card).toBeVisible();
  await card.click();

  await expect(page).toHaveURL(/\/examples\/crowd-benchmark\.html$/);
  await expect(page.getByTestId("crowd-canvas")).toBeVisible();
  await expect(page.getByTestId("crowd-status")).toHaveText("running");

  await expect
    .poll(
      async () => {
        const raw = await page.evaluate(() =>
          JSON.stringify(Reflect.get(window, "crowdBenchmarkStats") ?? null),
        );
        const parsed: unknown = JSON.parse(raw);
        if (typeof parsed !== "object" || parsed === null) {
          return 0;
        }
        const frames = readProp(parsed, "frameCount");
        return typeof frames === "number" ? frames : 0;
      },
      { timeout: 30_000 },
    )
    .toBeGreaterThanOrEqual(10);

  const statsJson = await page.evaluate(() =>
    JSON.stringify(Reflect.get(window, "crowdBenchmarkStats") ?? null),
  );
  const stats = parseBenchmarkStats(JSON.parse(statsJson));

  expect(stats.entityCount).toBe(2000);
  expect(stats.drawCalls).toBeLessThanOrEqual(5);
  expect(stats.triangles).toBeGreaterThanOrEqual(2000 * 12);
  expect(stats.transferredBytes).toBe(2000 * 10 * Float32Array.BYTES_PER_ELEMENT);
  expect(stats.poolAllocsAfterWarmup).toBe(0);

  await page.getByTestId("entity-count-trigger").click();
  await page.getByTestId("entity-count-option-500").click();
  await expect
    .poll(
      async () => {
        const raw = await page.evaluate(() =>
          JSON.stringify(Reflect.get(window, "crowdBenchmarkStats") ?? null),
        );
        const parsed: unknown = JSON.parse(raw);
        if (typeof parsed !== "object" || parsed === null) {
          return 0;
        }
        const count = readProp(parsed, "entityCount");
        return typeof count === "number" ? count : 0;
      },
      { timeout: 15_000 },
    )
    .toBe(500);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
