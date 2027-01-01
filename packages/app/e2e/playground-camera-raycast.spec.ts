import { expect, test } from "@playwright/test";
import { actWithUiSdk } from "./ui-sdk-agent-types";

interface CameraRaycastState {
  readonly levelId: string;
  readonly tick: number;
  readonly grounded: boolean;
  readonly arm: {
    readonly idealDistance: number;
    readonly currentDistance: number;
    readonly occluded: boolean;
  };
  readonly hitCount: number;
  readonly lastHit: {
    readonly targetId: string;
    readonly distanceMeters: number;
  } | null;
}

declare global {
  interface Window {
    __CAMERA_RAYCAST_PLAYGROUND_STATE__?: CameraRaycastState;
  }
}

test("switches levels, displays live spring-arm telemetry, and logs real raycast interactions", async ({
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

  await page.goto("/playground-camera-raycast.html");

  await expect(page.getByTestId("playground-canvas")).toBeVisible();
  await expect(page.getByTestId("pg-reticle")).toHaveText("+");
  await expect(page.getByTestId("tel-level")).toHaveText("camera-occlusion-lab");

  await expect
    .poll(
      async () =>
        page.evaluate(() => window["__CAMERA_RAYCAST_PLAYGROUND_STATE__"]?.grounded ?? false),
      { timeout: 10_000 },
    )
    .toBe(true);

  // Verify live spring-arm telemetry values rendered in DOM
  await expect(page.getByTestId("tel-ideal")).toContainText("m");
  await expect(page.getByTestId("tel-actual")).toContainText("m");
  await expect(page.getByTestId("tel-status")).toHaveText(/CLEAR|OCCLUDED/);

  // Fire raycast via button and assert real interacted event logged
  await page.getByTestId("pg-fire-btn").locator("button").click();
  await expect(page.getByTestId("log-count")).toHaveText("1");
  await expect(page.getByTestId("log-list")).toContainText("crate-open-center");

  // Switch to raycast-target-range via @ui-sdk agent and verify loadLevel() + KeyF interaction
  const switchResult = await actWithUiSdk(page, [
    { ref: "Level Select", action: "setValue", args: ["raycast-target-range"] },
  ]);
  expect(switchResult.ok).toBe(true);
  await expect(page.getByTestId("tel-level")).toHaveText("raycast-target-range", {
    timeout: 10_000,
  });
  await expect(page.getByTestId("log-count")).toHaveText("0");

  await expect
    .poll(
      async () =>
        page.evaluate(() => window["__CAMERA_RAYCAST_PLAYGROUND_STATE__"]?.grounded ?? false),
      { timeout: 10_000 },
    )
    .toBe(true);

  await page.keyboard.press("KeyF");
  await expect(page.getByTestId("log-count")).toHaveText("1", { timeout: 10_000 });
  await expect(page.getByTestId("log-list")).toContainText("target-2p5m");

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
