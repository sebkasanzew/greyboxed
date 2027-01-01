import { expect, type Page, test } from "@playwright/test";

interface AuditStateSnapshot {
  activeTab: string;
  verdictFilter: string;
  visibleCount: number;
  selectedSubsystemId: string | null;
  exportedMarkdownLength: number;
}

function isAuditStateSnapshot(value: unknown): value is AuditStateSnapshot {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  return (
    "activeTab" in value &&
    "verdictFilter" in value &&
    "visibleCount" in value &&
    "selectedSubsystemId" in value &&
    "exportedMarkdownLength" in value &&
    typeof value.visibleCount === "number" &&
    typeof value.exportedMarkdownLength === "number"
  );
}

async function readAuditState(page: Page): Promise<AuditStateSnapshot> {
  const raw: unknown = await page.evaluate(() => Reflect.get(window, "__OSS_AUDIT_STATE__"));
  if (!isAuditStateSnapshot(raw)) {
    throw new Error("Missing or invalid window.__OSS_AUDIT_STATE__");
  }
  return raw;
}

test("explores OSS replacement audits, exports markdown, and displays competitive landscape", async ({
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

  await page.goto("/playground-oss-audit.html");

  const initialState = await readAuditState(page);
  const totalCount = initialState.visibleCount;
  expect(totalCount).toBeGreaterThan(10);
  expect(initialState.activeTab).toBe("oss");
  expect(initialState.verdictFilter).toBe("All");

  // Click another subsystem card and confirm the detail panel updates
  const targetCard = page.getByTestId("subsystem-card-sculta-quarantine");
  await expect(targetCard).toBeVisible();
  await targetCard.click();
  await expect(page.locator("#detail-drawer")).toContainText("sculta-3d Asset Compiler");
  const afterSelect = await readAuditState(page);
  expect(afterSelect.selectedSubsystemId).toBe("sculta-quarantine");

  // Filter by "Replace Now"
  await page.getByRole("button", { name: "Replace Now", exact: true }).click();
  const filteredState = await readAuditState(page);
  expect(filteredState.verdictFilter).toBe("Replace Now");
  expect(filteredState.visibleCount).toBeGreaterThan(0);
  expect(filteredState.visibleCount).toBeLessThan(totalCount);

  // Search for "base64"
  const searchInput = page.getByTestId("oss-search");
  await searchInput.fill("base64");
  const base64Card = page.getByTestId("subsystem-card-base64");
  await expect(base64Card).toBeVisible();
  const searchState = await readAuditState(page);
  expect(searchState.visibleCount).toBe(1);

  // Export filtered decisions as Markdown
  await page.getByTestId("btn-export-md").click();
  const exportOutput = page.locator("#export-output");
  await expect(exportOutput).toBeVisible();
  const markdownText = await exportOutput.inputValue();
  expect(markdownText).toContain("# greyboxed OSS Replacement Decisions");
  expect(markdownText).toContain("Base64 Codec");
  const exportState = await readAuditState(page);
  expect(exportState.exportedMarkdownLength).toBeGreaterThan(0);

  // Switch to Competitive Landscape tab
  await page.getByTestId("tab-competitive").click();
  await expect(page.locator("#uniqueness-scorecard")).toBeVisible();
  await expect(page.locator("#uniqueness-scorecard")).toContainText("9.5 / 10");
  await expect(page.locator("#engines-tbody")).toBeVisible();
  await expect(page.locator("#engines-tbody")).toContainText("PlayCanvas");
  await expect(page.locator("#engines-tbody")).toContainText("Babylon.js");
  await expect(page.locator("#engines-tbody")).toContainText("Godot 4");

  const competitiveState = await readAuditState(page);
  expect(competitiveState.activeTab).toBe("competitive");

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
