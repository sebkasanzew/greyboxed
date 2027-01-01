import { expect, test } from "@playwright/test";

test("loads Effect.ts empirical explorer, displays metrics, switches tabs, and filters 22 tests with zero errors", async ({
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

  await page.goto("/playground-effect-eval.html");

  await expect(page.getByTestId("ev-verdict")).toContainText("DO NOT ADOPT IN CORE");
  await expect(page.getByTestId("ev-view")).toHaveAttribute("data-active-tab", "overview");
  await expect(page.getByTestId("ev-view")).toContainText("11 / 12");
  await expect(page.getByTestId("ev-view")).toContainText("58.11×");

  // Switch to 22-Test Matrix tab and verify filtering
  await page.getByTestId("ev-tab-matrix").click();
  await expect(page.getByTestId("ev-view")).toHaveAttribute("data-active-tab", "matrix");
  await expect(page.locator("#ev-view tbody tr")).toHaveCount(22);

  await page.getByTestId("ev-filter-task1").click();
  await expect(page.locator("#ev-view tbody tr")).toHaveCount(12);

  await page.getByTestId("ev-filter-task2").click();
  await expect(page.locator("#ev-view tbody tr")).toHaveCount(10);

  // Switch to Code Diff Explorer tab
  await page.getByTestId("ev-tab-code").click();
  await expect(page.getByTestId("ev-view")).toHaveAttribute("data-active-tab", "code");
  await expect(page.getByTestId("ev-view")).toContainText("Effect.catchAllCause");
  await expect(page.getByTestId("ev-view")).toContainText("parseResult.value");

  // Switch to Package Verdict tab
  await page.getByTestId("ev-tab-verdict").click();
  await expect(page.getByTestId("ev-view")).toHaveAttribute("data-active-tab", "verdict");
  await expect(page.getByTestId("ev-view")).toContainText("@greyboxed/sim");
  await expect(page.getByTestId("ev-view")).toContainText("80.42 MB");

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
