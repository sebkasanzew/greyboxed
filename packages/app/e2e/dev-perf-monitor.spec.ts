import { expect, type Page, test } from "@playwright/test";

function boxesSeparated(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return (
    a.x + a.width <= b.x + 1 ||
    b.x + b.width <= a.x + 1 ||
    a.y + a.height <= b.y + 1 ||
    b.y + b.height <= a.y + 1
  );
}

async function assertNoPairOverlap(page: Page, idA: string, idB: string): Promise<void> {
  await expect
    .poll(
      async () => {
        const boxA = await page.getByTestId(idA).boundingBox();
        const boxB = await page.getByTestId(idB).boundingBox();
        if (boxA === null || boxB === null) return false;
        return boxesSeparated(boxA, boxB);
      },
      { timeout: 3_000 },
    )
    .toBe(true);
}

test("Release / has zero stats-gl DOM and Dev Workbench Perf toggle mounts/unmounts cleanly", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await expect(page.getByTestId("game-canvas")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("stats-gl-overlay")).toHaveCount(0);
  await expect(page.locator(".gb-stats-gl-overlay")).toHaveCount(0);

  await page.goto("/?dev=1");
  await expect(page.getByTestId("workbench-root")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("stats-gl-overlay")).toHaveCount(0);

  const perfToggle = page.getByTestId("toggle-perf");
  await expect(perfToggle).toBeVisible();
  await perfToggle.click();

  const overlay = page.getByTestId("stats-gl-overlay");
  await expect(overlay).toBeVisible({ timeout: 10_000 });
  await expect(overlay.locator("canvas").first()).toBeVisible();
  await assertNoPairOverlap(page, "stats-gl-overlay", "island-top-body");
  await assertNoPairOverlap(page, "stats-gl-overlay", "island-rail-body");
  await assertNoPairOverlap(page, "stats-gl-overlay", "island-inspector-body");

  await perfToggle.click();
  await expect(overlay).toBeHidden();

  await perfToggle.click();
  await expect(overlay).toBeVisible();

  await page.getByTestId("btn-close-workbench").click();
  await expect(page.getByTestId("workbench-root")).toHaveCount(0);
  await expect(page.getByTestId("stats-gl-overlay")).toHaveCount(0);
  await expect(page.locator(".gb-stats-gl-overlay")).toHaveCount(0);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
