import { expect, test } from "@playwright/test";

test("3D-TV HTML Surface showcase renders interactively and switches sources", async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  // Abort external iframe navigations in offline/sandboxed CI while keeping fallback test deterministic.
  await page.route("https://example.com/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><html><body><h1>External Stub</h1></body></html>",
    }),
  );

  await page.goto("/examples/html-surface.html");

  const canvas = page.getByTestId("html-surface-canvas");
  await expect(canvas).toBeVisible();
  await expect(page.getByTestId("surface-mode-badge")).toContainText(
    /mode: (canvas-texture|css3d)/,
  );
  await expect(page.getByTestId("surface-fallback-badge")).toContainText(/fallback:/);

  const count = page.getByTestId("tv-count");
  await expect(count).toHaveText("Count: 0");
  await page.getByTestId("tv-increment-btn").click();
  await expect(count).toHaveText("Count: 1");
  await expect(page.getByTestId("surface-action-badge")).toHaveText("actions: 1");

  await page.getByTestId("tv-note-input").fill("hello 3d tv");
  await expect(page.getByTestId("tv-note-input")).toHaveValue("hello 3d tv");

  await page.getByRole("button", { name: "Same-Origin Iframe" }).click();
  await expect(page.getByTestId("html-surface-iframe-tv-main")).toHaveAttribute(
    "src",
    "/examples/tv-app.html",
  );
  const tvFrame = page.frameLocator("[data-testid='html-surface-iframe-tv-main']");
  await expect(tvFrame.getByTestId("iframe-ping-count")).toHaveText("Pings: 0");
  await tvFrame.getByTestId("iframe-ping-btn").click();
  await expect(tvFrame.getByTestId("iframe-ping-count")).toHaveText("Pings: 1");

  const orbitBtn = page.getByRole("button", { name: "Orbit" });
  await orbitBtn.click();
  await expect(orbitBtn).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(150);
  await orbitBtn.click();
  await expect(orbitBtn).toHaveAttribute("aria-pressed", "false");

  await page.getByRole("button", { name: "auto" }).click();
  await expect(page.getByTestId("surface-mode-badge")).toContainText(
    /mode: (canvas-texture|css3d)/,
  );
  await expect(page.getByTestId("surface-fallback-badge")).toContainText(/fallback:/);

  await page.getByRole("button", { name: "Cross-Origin Iframe" }).click();
  await expect(page.getByTestId("surface-mode-badge")).toHaveText("mode: css3d");
  await expect(page.getByTestId("surface-fallback-badge")).toHaveText(
    "fallback: cross-origin-iframe",
  );

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
