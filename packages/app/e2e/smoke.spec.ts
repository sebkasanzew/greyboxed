import { expect, test } from "@playwright/test";

function parsePositionX(text: string): number {
  const first = text.split(",")[0]?.trim() ?? "";
  return Number.parseFloat(first);
}

test("renders canvas, processes WASD/Space/R input, and logs zero runtime errors", async ({
  page,
}, testInfo) => {
  const expectedRuntime = testInfo.project.name.endsWith("worker") ? "worker" : "local";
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

  await page.goto("/");

  const canvas = page.getByTestId("game-canvas");
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  expect(box?.width ?? 0).toBeGreaterThan(100);
  expect(box?.height ?? 0).toBeGreaterThan(100);

  await expect(page.getByTestId("hud-runtime")).toHaveText(expectedRuntime);

  const ticksEl = page.getByTestId("hud-ticks");
  await expect
    .poll(async () => Number.parseInt((await ticksEl.textContent()) ?? "0", 10))
    .toBeGreaterThan(5);

  const posEl = page.getByTestId("hud-pos");
  const initialX = parsePositionX((await posEl.textContent()) ?? "0");

  await page.keyboard.down("KeyD");
  await page.keyboard.press("Space");
  await page.waitForTimeout(400);
  await page.keyboard.up("KeyD");

  await expect
    .poll(async () => parsePositionX((await posEl.textContent()) ?? "0"))
    .toBeGreaterThan(initialX + 0.5);

  await page.keyboard.press("KeyR");
  await expect
    .poll(async () => Math.abs(parsePositionX((await posEl.textContent()) ?? "99")))
    .toBeLessThan(0.5);
  await expect(page.getByTestId("hud-event")).toContainText("reset@");

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
