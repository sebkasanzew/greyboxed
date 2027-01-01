import { expect, test } from "@playwright/test";

interface SnapshotItem {
  readonly ref: string;
  readonly component: string;
  readonly label?: string;
  readonly actions: readonly string[];
  readonly checked?: unknown;
  readonly value?: unknown;
  readonly selected?: unknown;
}

interface AgentActResult {
  readonly ok: boolean;
  readonly error?: { readonly step: number; readonly message: string };
}

interface PlaygroundState {
  readonly paused: boolean;
  readonly cameraPreset: string;
  readonly selectedEntityId: string | null;
  readonly resetCount: number;
  readonly tick: number;
  readonly lastEventSource: string;
}

declare global {
  interface Window {
    __UI_SDK_AGENT__?: {
      snapshot(): SnapshotItem[];
      act(input: {
        steps: readonly { ref: string; action: string; args?: readonly unknown[] }[];
      }): Promise<AgentActResult>;
    };
    __UI_SDK_PLAYGROUND_STATE__?: PlaygroundState;
  }
}

test("exposes 2D HUD and 3D entities via @ui-sdk agent bridge with zero errors", async ({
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

  await page.goto("/playground-ui-sdk.html");

  const canvas = page.getByTestId("playground-canvas");
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  expect(box?.width ?? 0).toBeGreaterThan(100);
  expect(box?.height ?? 0).toBeGreaterThan(100);

  await expect
    .poll(() =>
      page.evaluate(() => ({
        hasAgent: window["__UI_SDK_AGENT__"] !== undefined,
        tick: window["__UI_SDK_PLAYGROUND_STATE__"]?.tick ?? 0,
      })),
    )
    .toMatchObject({ hasAgent: true });

  await expect
    .poll(() =>
      page.evaluate(() => {
        const agent = window["__UI_SDK_AGENT__"];
        return agent === undefined ? 0 : agent.snapshot().length;
      }),
    )
    .toBeGreaterThanOrEqual(5);

  const snapshot = await page.evaluate(() => {
    const agent = window["__UI_SDK_AGENT__"];
    if (agent === undefined) {
      throw new Error("Missing __UI_SDK_AGENT__");
    }
    return agent.snapshot();
  });

  const labels = snapshot.map((item) => item.label);
  expect(labels).toContain("Simulation Paused");
  expect(labels).toContain("Camera View Preset");
  expect(labels).toContain("Reset Simulation");
  expect(labels).toContain("player-1");
  expect(labels).toContain("prop-landmark-1");

  const actResult = await page.evaluate(async () => {
    const agent = window["__UI_SDK_AGENT__"];
    if (agent === undefined) {
      throw new Error("Missing __UI_SDK_AGENT__");
    }
    return agent.act({
      steps: [
        { ref: "Simulation Paused", action: "setChecked", args: [true] },
        { ref: "Camera View Preset", action: "setValue", args: ["top-down"] },
        { ref: "prop-landmark-1", action: "setSelected", args: [true] },
      ],
    });
  });

  expect(actResult.ok).toBe(true);

  await expect
    .poll(() => page.evaluate(() => window["__UI_SDK_PLAYGROUND_STATE__"]))
    .toMatchObject({
      paused: true,
      cameraPreset: "top-down",
      selectedEntityId: "prop-landmark-1",
      lastEventSource: "agent",
    });

  await expect(page.getByTestId("pause-switch")).toHaveAttribute("data-checked", "");
  await expect(page.getByTestId("badge-prop-landmark-1")).toHaveAttribute("data-selected", "");
  await expect(page.getByTestId("agent-snapshot-json")).toContainText('"selected": true');
  await expect(page.getByTestId("agent-snapshot-json")).toContainText('"value": "top-down"');

  // Verify interactive badge click updates semantic selection back to player-1
  await page.getByTestId("badge-player-1").click();
  await expect
    .poll(() => page.evaluate(() => window["__UI_SDK_PLAYGROUND_STATE__"]?.selectedEntityId))
    .toBe("player-1");

  // Verify reset button increments resetCount through InputSource
  await page.getByTestId("reset-btn").locator("button").click();
  await expect
    .poll(() => page.evaluate(() => window["__UI_SDK_PLAYGROUND_STATE__"]?.resetCount ?? 0))
    .toBeGreaterThanOrEqual(1);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
