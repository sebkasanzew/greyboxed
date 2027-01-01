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

async function assertInViewport(page: Page, testId: string): Promise<void> {
  const viewport = page.viewportSize();
  const box = await page.getByTestId(testId).boundingBox();
  expect(viewport).not.toBeNull();
  expect(box).not.toBeNull();
  if (viewport === null || box === null) return;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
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

async function assertIslandToggleCycle(page: Page, toggleTestId: string): Promise<void> {
  const toggle = page.getByTestId(toggleTestId);
  const island = toggle.locator("xpath=ancestor::div[contains(@class, 'gb-island')]");
  await expect(island).toHaveAttribute("data-collapsed", "false");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");

  await toggle.click();
  await expect(island).toHaveAttribute("data-collapsed", "true");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toBeVisible();
  await assertInViewport(page, toggleTestId);

  await toggle.click();
  await expect(island).toHaveAttribute("data-collapsed", "false");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}

test("Variant D hybrid layout, mode-aware islands, schema popover, and animated toggles", async ({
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
  await page.goto("/?dev=1");
  await expect(page.getByTestId("variant-d-root")).toBeVisible({ timeout: 10_000 });

  // Top pill: no "greyboxed" text and no "Inspector" button
  const topPill = page.getByTestId("island-top-body");
  await expect(topPill).not.toContainText(/greyboxed/i);
  await expect(topPill.getByRole("button", { name: "Inspector" })).toHaveCount(0);
  await expect(page.getByTestId("btn-toggle-sheet")).toHaveCount(0);
  await expect(topPill.getByTestId("select-level-trigger")).toBeVisible();
  await expect(topPill.getByTestId("mode-toggle")).toBeVisible();
  await expect(topPill.getByTestId("btn-close-workbench")).toBeVisible();

  // Left rail: camera, overlays, import/export only — no duplicate level/mode controls
  const rail = page.getByTestId("island-rail-body");
  await Promise.all(
    [
      "btn-cam-orbit",
      "btn-cam-topdown",
      "btn-cam-focus",
      "toggle-grid",
      "toggle-spawn",
      "toggle-triggers",
      "btn-open-import",
      "btn-open-export",
    ].map((id) => expect(rail.getByTestId(id)).toBeVisible()),
  );
  await expect(rail.getByTestId("select-level")).toHaveCount(0);
  await expect(rail.getByTestId("btn-toggle-playtest")).toHaveCount(0);

  // Inspect mode: selected entity visible, playtest status bar hidden
  await expect(page.getByTestId("island-inspector-body")).toBeVisible();
  await expect(page.getByTestId("island-status-body")).toBeHidden();
  await assertNoPairOverlap(page, "btn-health-popover", "island-rail-body");
  await assertNoPairOverlap(page, "island-rail-body", "island-inspector-body");
  await assertNoPairOverlap(page, "island-inspector-body", "prototype-switcher");

  // Top-left Schema popover opens showing validation & lint details
  await expect(page.getByTestId("btn-health-popover")).toContainText("Schema");
  await page.getByTestId("btn-health-popover").click();
  const schemaPop = page.getByTestId("schema-popover-content");
  await expect(schemaPop).toBeVisible();
  await expect(schemaPop.getByTestId("schema-badge")).toBeVisible();
  await expect(schemaPop.getByTestId("lint-badge")).toBeVisible();
  await expect(schemaPop.getByTestId("btn-copy-json")).toBeVisible();
  await page.keyboard.press("Escape");

  // Level select works at 1280x720 and Outliner popover selects entity
  await page.getByTestId("select-level-trigger").click();
  await page.getByTestId("select-level-option-courtyard").click();
  await page.getByTestId("btn-outliner-popover").click();
  await page.getByTestId("outliner-item-elevator-center").click();
  await expect(page.getByTestId("selected-id")).toHaveText("PLAT_elevator-center");
  await page.keyboard.press("Escape");

  // Collapse & restore all 3 inspect-mode hidable islands
  await assertIslandToggleCycle(page, "toggle-island-top");
  await assertIslandToggleCycle(page, "toggle-island-rail");
  await assertIslandToggleCycle(page, "toggle-island-inspector");

  // Switch to playtest mode: status bar visible, selected entity hidden
  await page.getByTestId("btn-toggle-playtest").click();
  await expect(page.getByTestId("island-status-body")).toBeVisible();
  await expect(page.getByTestId("island-inspector-body")).toBeHidden();
  await expect(page.getByTestId("telemetry-backend")).toBeVisible();
  await assertNoPairOverlap(page, "island-status-body", "prototype-switcher");
  await assertIslandToggleCycle(page, "toggle-island-status");

  // Narrow 820x720 viewport: zero overlap and level select stays clickable
  await page.setViewportSize({ width: 820, height: 720 });
  await assertNoPairOverlap(page, "btn-health-popover", "island-top-body");
  await assertNoPairOverlap(page, "btn-health-popover", "island-rail-body");
  await assertNoPairOverlap(page, "island-status-body", "prototype-switcher");
  await page.getByTestId("btn-mode-inspect").click();
  await expect(page.getByTestId("island-inspector-body")).toBeVisible();
  await assertNoPairOverlap(page, "island-rail-body", "toggle-island-inspector");
  await assertNoPairOverlap(page, "island-inspector-body", "prototype-switcher");

  await page.getByTestId("select-level-trigger").click();
  await page.getByTestId("select-level-option-stepping-stones").click();
  await expect(page.getByTestId("select-level-trigger")).toContainText("stepping-stones");

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
