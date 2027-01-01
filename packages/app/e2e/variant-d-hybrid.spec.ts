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

async function assertToggleFlush(
  page: Page,
  toggleId: string,
  bodyId: string,
  edge: "top" | "left" | "bottom",
): Promise<void> {
  await expect
    .poll(
      async () => {
        const toggleBox = await page.getByTestId(toggleId).boundingBox();
        const bodyBox = await page.getByTestId(bodyId).boundingBox();
        if (toggleBox === null || bodyBox === null) return false;
        if (edge === "bottom") {
          return Math.abs(toggleBox.y + toggleBox.height - bodyBox.y) <= 2;
        }
        const flushX = Math.abs(toggleBox.x - (bodyBox.x + bodyBox.width)) <= 2;
        if (edge === "left") return flushX;
        const toggleCenterY = toggleBox.y + toggleBox.height / 2;
        const bodyCenterY = bodyBox.y + bodyBox.height / 2;
        return flushX && Math.abs(toggleCenterY - bodyCenterY) <= 2;
      },
      { timeout: 3_000 },
    )
    .toBe(true);
}

async function assertHasBackdropBlur(
  page: Page,
  selector: string,
  testId?: string,
): Promise<string> {
  const target = testId === undefined ? page.locator(selector) : page.getByTestId(testId);
  await expect(target).toBeVisible();
  const filter = await target.evaluate((el) => {
    const style = getComputedStyle(el);
    return style.backdropFilter || style.getPropertyValue("-webkit-backdrop-filter");
  });
  expect(filter).toContain("blur(");
  return filter;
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
  await expect
    .poll(async () => {
      const vp = page.viewportSize();
      const box = await toggle.boundingBox();
      if (vp === null || box === null) return false;
      return (
        box.x >= 0 &&
        box.y >= 0 &&
        box.x + box.width <= vp.width + 1 &&
        box.y + box.height <= vp.height + 1
      );
    })
    .toBe(true);

  await toggle.click();
  await expect(island).toHaveAttribute("data-collapsed", "false");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}

function trackPageErrors(page: Page): {
  readonly consoleErrors: string[];
  readonly pageErrors: string[];
} {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });
  return { consoleErrors, pageErrors };
}

test("Variant D layout, rail Schema popover, frosted popups, and outliner selection", async ({
  page,
}) => {
  const { consoleErrors, pageErrors } = trackPageErrors(page);

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/?dev=1");
  await expect(page.getByTestId("variant-d-root")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("prototype-switcher")).toHaveCount(0);

  // Top pill: no "greyboxed" text and no "Inspector" button
  const topPill = page.getByTestId("island-top-body");
  await expect(topPill).not.toContainText(/greyboxed/i);
  await expect(topPill.getByRole("button", { name: "Inspector" })).toHaveCount(0);
  await expect(page.getByTestId("btn-toggle-sheet")).toHaveCount(0);
  await expect(topPill.getByTestId("select-level-trigger")).toBeVisible();
  await expect(topPill.getByTestId("mode-toggle")).toBeVisible();
  await expect(topPill.getByTestId("btn-close-workbench")).toBeVisible();

  // Left rail: camera, overlays, import/export, and Schema — no duplicate level/mode controls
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
      "btn-health-popover",
    ].map((id) => expect(rail.getByTestId(id)).toBeVisible()),
  );
  await expect(rail.getByTestId("select-level")).toHaveCount(0);
  await expect(rail.getByTestId("btn-toggle-playtest")).toHaveCount(0);
  const exportBox = await rail.getByTestId("btn-open-export").boundingBox();
  const schemaBox = await rail.getByTestId("btn-health-popover").boundingBox();
  expect(exportBox).not.toBeNull();
  expect(schemaBox).not.toBeNull();
  if (exportBox !== null && schemaBox !== null) {
    expect(schemaBox.y).toBeGreaterThanOrEqual(exportBox.y + exportBox.height - 1);
  }

  // Inspect mode: flush inline carets, selected entity visible, playtest status bar hidden
  await expect(page.getByTestId("island-inspector-body")).toBeVisible();
  await expect(page.getByTestId("island-status-body")).toBeHidden();
  await assertToggleFlush(page, "toggle-island-top", "island-top-body", "top");
  await assertToggleFlush(page, "toggle-island-rail", "island-rail-body", "left");
  await assertToggleFlush(page, "toggle-island-inspector", "island-inspector-body", "bottom");
  await assertNoPairOverlap(page, "island-rail-body", "island-top-body");
  await assertNoPairOverlap(page, "island-rail-body", "island-inspector-body");

  // Schema popover opens to the right of the rail with blurred frosted glass
  await expect(page.getByTestId("btn-health-popover")).toContainText("Schema");
  await page.getByTestId("btn-health-popover").click();
  const schemaPop = page.getByTestId("schema-popover-content");
  await assertHasBackdropBlur(page, "", "schema-popover-content");
  const railBox = await rail.boundingBox();
  const popBox = await schemaPop.boundingBox();
  expect(railBox).not.toBeNull();
  expect(popBox).not.toBeNull();
  if (railBox !== null && popBox !== null) {
    expect(popBox.x).toBeGreaterThanOrEqual(railBox.x + railBox.width);
  }
  await expect(schemaPop.getByTestId("schema-badge")).toBeVisible();
  await expect(schemaPop.getByTestId("lint-badge")).toBeVisible();
  await expect(schemaPop.getByTestId("btn-copy-json")).toBeVisible();
  await page.keyboard.press("Escape");

  // Level select opens blurred dropdown and Outliner popover selects entity
  await page.getByTestId("select-level-trigger").click();
  await assertHasBackdropBlur(page, "ui-select-content");
  await page.getByTestId("select-level-option-courtyard").click();
  await page.getByTestId("btn-outliner-popover").click();
  await page.getByTestId("outliner-item-elevator-center").click();
  await expect(page.getByTestId("selected-id")).toHaveText("PLAT_elevator-center");
  await page.keyboard.press("Escape");

  // Export .glb dialog opens with blurred frosted glass
  await page.getByTestId("btn-open-export").click();
  await assertHasBackdropBlur(page, '[data-testid="dialog-export-glb"] ui-dialog-content');
  await page.getByTestId("btn-close-export").click();
  await expect(page.getByTestId("dialog-export-glb")).toBeHidden();

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("Variant D animated hidable islands, playtest mode switch, and 820x720 narrow layout", async ({
  page,
}) => {
  const { consoleErrors, pageErrors } = trackPageErrors(page);

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/?dev=1");
  await expect(page.getByTestId("variant-d-root")).toBeVisible({ timeout: 10_000 });

  // Collapse & restore all 3 inspect-mode hidable islands
  await assertIslandToggleCycle(page, "toggle-island-top");
  await assertIslandToggleCycle(page, "toggle-island-rail");
  await assertIslandToggleCycle(page, "toggle-island-inspector");

  // Switch to playtest mode: status bar visible, selected entity hidden
  await page.getByTestId("btn-toggle-playtest").click();
  await expect(page.getByTestId("island-status-body")).toBeVisible();
  await expect(page.getByTestId("island-inspector-body")).toBeHidden();
  await expect(page.getByTestId("telemetry-backend")).toBeVisible();
  await assertToggleFlush(page, "toggle-island-status", "island-status-body", "bottom");
  await assertIslandToggleCycle(page, "toggle-island-status");

  // Narrow 820x720 viewport: bottom inset stays 14px, zero overlap, controls stay clickable
  await page.setViewportSize({ width: 820, height: 720 });
  await assertNoPairOverlap(page, "island-rail-body", "island-top-body");
  await assertNoPairOverlap(page, "island-rail-body", "island-status-body");
  const statusEdgeInset = await page
    .getByTestId("island-status-body")
    .evaluate((el) => (el.parentElement === null ? "" : getComputedStyle(el.parentElement).bottom));
  expect(statusEdgeInset).toBe("14px");
  await assertIslandToggleCycle(page, "toggle-island-top");
  await page.getByTestId("btn-mode-inspect").click();
  await expect(page.getByTestId("island-inspector-body")).toBeVisible();
  await assertNoPairOverlap(page, "island-rail-body", "toggle-island-inspector");
  await assertNoPairOverlap(page, "island-rail-body", "island-inspector-body");
  const inspectorEdgeInset = await page
    .getByTestId("island-inspector-body")
    .evaluate((el) => (el.parentElement === null ? "" : getComputedStyle(el.parentElement).bottom));
  expect(inspectorEdgeInset).toBe("14px");

  await page.getByTestId("select-level-trigger").click();
  await page.getByTestId("select-level-option-stepping-stones").click();
  await expect(page.getByTestId("select-level-trigger")).toContainText("stepping-stones");

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
