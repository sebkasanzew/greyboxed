import { expect, type Page, test } from "@playwright/test";

interface AuditStateSnapshot {
  activeTab: string;
  verdictFilter: string;
  visibleCount: number;
  selectedSubsystemId: string | null;
  sortMode: string;
  exportedMarkdownLength: number;
}

const REQUIRED_KEYS = [
  "activeTab",
  "verdictFilter",
  "visibleCount",
  "selectedSubsystemId",
  "sortMode",
  "exportedMarkdownLength",
] as const;

function isAuditStateSnapshot(value: unknown): value is AuditStateSnapshot {
  if (typeof value !== "object" || value === null) return false;
  return (
    REQUIRED_KEYS.every((key) => key in value) &&
    typeof Reflect.get(value, "visibleCount") === "number" &&
    typeof Reflect.get(value, "exportedMarkdownLength") === "number"
  );
}

async function readAuditState(page: Page): Promise<AuditStateSnapshot> {
  const raw: unknown = await page.evaluate(() => Reflect.get(window, "__OSS_AUDIT_STATE__"));
  if (!isAuditStateSnapshot(raw)) {
    throw new Error("Missing or invalid window.__OSS_AUDIT_STATE__");
  }
  return raw;
}

test("serves OSS audit under /examples/, filters shipped adoptions, sorts via ui-select, and shows scorecard", async ({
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

  await page.goto("/examples/");
  const card = page.locator('a[href="/examples/oss-audit.html"]');
  await expect(card).toBeVisible();
  await card.click();
  await expect(page).toHaveURL(/\/examples\/oss-audit\.html$/);

  await expect(page.getByTestId("back-to-game")).toHaveAttribute("href", "/");
  await expect(page.getByTestId("back-to-workbench")).toHaveAttribute("href", "/?dev=1");
  await expect(page.getByTestId("back-to-examples")).toHaveAttribute("href", "/examples/");

  await expect
    .poll(async () => page.evaluate(() => Reflect.get(window, "__OSS_AUDIT_STATE__") !== undefined))
    .toBe(true);

  const initialState = await readAuditState(page);
  const totalCount = initialState.visibleCount;
  expect(totalCount).toBeGreaterThan(10);
  expect(initialState.activeTab).toBe("oss");
  expect(initialState.verdictFilter).toBe("All");

  // Sort using @ui-sdk/web <ui-select>
  await page.getByTestId("oss-sort-trigger").click();
  await page.getByTestId("oss-sort-option-name").click();
  await expect.poll(async () => (await readAuditState(page)).sortMode).toBe("name");

  // Select a subsystem card and confirm detail drawer updates
  const targetCard = page.getByTestId("subsystem-card-sculta-quarantine");
  await expect(targetCard).toBeVisible();
  await targetCard.click();
  await expect(page.locator("#detail-drawer")).toContainText("sculta-3d Asset Compiler");
  expect((await readAuditState(page)).selectedSubsystemId).toBe("sculta-quarantine");

  // Filter by "Shipped / Adopted"
  await page.getByRole("button", { name: "Shipped / Adopted", exact: true }).click();
  const filteredState = await readAuditState(page);
  expect(filteredState.verdictFilter).toBe("Shipped / Adopted");
  expect(filteredState.visibleCount).toBeGreaterThan(5);
  expect(filteredState.visibleCount).toBeLessThan(totalCount);

  // Search for "base64"
  await page.getByTestId("oss-search").fill("base64");
  await expect(page.getByTestId("subsystem-card-base64")).toBeVisible();
  expect((await readAuditState(page)).visibleCount).toBe(1);

  // Export filtered decisions as Markdown
  await page.getByTestId("btn-export-md").click();
  const exportOutput = page.locator("#export-output");
  await expect(exportOutput).toBeVisible();
  const markdownText = await exportOutput.inputValue();
  expect(markdownText).toContain("# greyboxed OSS Replacement Decisions");
  expect(markdownText).toContain("Base64 Codec (PR #33)");
  expect((await readAuditState(page)).exportedMarkdownLength).toBeGreaterThan(0);

  // Switch to Competitive Landscape tab
  await page.getByTestId("tab-competitive").click();
  await expect(page.locator("#uniqueness-scorecard")).toContainText("9.8 / 10");
  await expect(page.locator("#engines-tbody")).toContainText("PlayCanvas");
  await expect(page.locator("#engines-tbody")).toContainText("Babylon.js");
  await expect(page.locator("#engines-tbody")).toContainText("Godot 4");
  expect((await readAuditState(page)).activeTab).toBe("competitive");

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
