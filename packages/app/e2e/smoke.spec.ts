import { existsSync } from "node:fs";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { attachRuntimeErrorCollectors } from "./helpers";
import { actWithUiSdk, getUiSdkSnapshot } from "./ui-sdk-agent-types";

const HAS_EXAMPLE_LEVELS = existsSync(path.resolve(import.meta.dirname, "../examples/levels"));

interface BrowserSceneDiagnostics {
  readonly tick: number;
  readonly triangles: number;
  readonly cameraPosition: { readonly x: number; readonly y: number; readonly z: number };
  readonly visibleEntityIds: readonly string[];
  readonly entities: readonly {
    readonly id: string;
    readonly groundClearanceMeters: number | null;
  }[];
  readonly framebuffer: {
    readonly isBlank: boolean;
  } | null;
}

declare global {
  interface Window {
    __GREYBOXED_SCENE_DIAGNOSTICS__?: BrowserSceneDiagnostics;
    __GREYBOXED_DEV__?: {
      open(): Promise<void>;
      close(): void;
      isOpen(): boolean;
    };
  }
}

const PLAYER_ENTITY_ID = "player-1";

async function readDiagnostics(page: Page): Promise<BrowserSceneDiagnostics | undefined> {
  return page.evaluate(() => window["__GREYBOXED_SCENE_DIAGNOSTICS__"]);
}

function isPlayerGroundedInView(d: BrowserSceneDiagnostics): boolean {
  const player = d.entities.find((entry) => entry.id === PLAYER_ENTITY_ID);
  const clearance = player?.groundClearanceMeters;
  if (typeof clearance !== "number") return false;
  return clearance >= -0.08 && clearance <= 0.15;
}

function isDiagnosticsHealthy(d: BrowserSceneDiagnostics | undefined): boolean {
  if (d === undefined || d.framebuffer?.isBlank !== false) return false;
  if (d.triangles <= 0 || !d.visibleEntityIds.includes(PLAYER_ENTITY_ID)) return false;
  return isPlayerGroundedInView(d);
}

async function assertSceneDiagnosticsHealthy(page: Page): Promise<void> {
  await expect
    .poll(async () => isDiagnosticsHealthy(await readDiagnostics(page)), { timeout: 10_000 })
    .toBe(true);
}

async function verifyExampleLevelHotkeys(page: Page, tickBeforeSwitch: number): Promise<void> {
  if (!HAS_EXAMPLE_LEVELS) return;
  await page.evaluate(() => {
    let minTick = Number.POSITIVE_INFINITY;
    const poll = (): void => {
      const t = window["__GREYBOXED_SCENE_DIAGNOSTICS__"]?.tick;
      if (typeof t === "number" && t < minTick) {
        minTick = t;
        document.documentElement.dataset["minTickAfterSwitch"] = String(minTick);
      }
      if (document.documentElement.dataset["stopTickPoll"] !== "1") {
        window.requestAnimationFrame(poll);
      }
    };
    poll();
  });
  await page.keyboard.press("Digit2");
  await expect
    .poll(
      async () =>
        Number.parseInt(
          (await page.evaluate(() => document.documentElement.dataset["minTickAfterSwitch"])) ??
            "999999",
          10,
        ),
      { timeout: 10_000 },
    )
    .toBeLessThan(tickBeforeSwitch);
  await page.evaluate(() => {
    document.documentElement.dataset["stopTickPoll"] = "1";
  });
  await page.keyboard.press("Digit1");
  await expect
    .poll(async () => (await readDiagnostics(page))?.tick ?? 0, { timeout: 10_000 })
    .toBeGreaterThan(5);
}

async function verifyExampleWorkbenchSwitch(page: Page): Promise<void> {
  if (!HAS_EXAMPLE_LEVELS) return;
  const switchLevel = await actWithUiSdk(page, [
    { ref: "Level Select", action: "setValue", args: ["stepping-stones"] },
  ]);
  expect(switchLevel.ok).toBe(true);
  await expect(page.getByTestId("badge-prop-summit-beacon")).toBeAttached({ timeout: 10_000 });
}

test("boots clean release game on /, handles input, and lazily toggles Dev Workbench via shortcut/console", async ({
  page,
}) => {
  const { consoleErrors, pageErrors } = attachRuntimeErrorCollectors(page);

  await page.goto("/");

  // Clean release mode: ONLY canvas + subtle reticle — ZERO debug HUD/workbench/overlays/agent
  const canvas = page.getByTestId("game-canvas");
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(100);
  expect(box?.height ?? 0).toBeGreaterThan(100);
  await expect(page.locator(".reticle")).toBeVisible();
  await expect(page.getByTestId("dev-workbench")).toHaveCount(0);
  await expect(page.getByTestId("hud-runtime")).toHaveCount(0);
  await expect(page.locator(".scene-entity-badge")).toHaveCount(0);
  expect(await page.evaluate(() => "__UI_SDK_AGENT__" in window)).toBe(false);

  await expect
    .poll(async () => (await readDiagnostics(page))?.tick ?? 0, { timeout: 10_000 })
    .toBeGreaterThan(5);
  await assertSceneDiagnosticsHealthy(page);

  // Release-mode gameplay input: F interact, Space jump, D move right, R reset, 2/1 level switch
  await page.keyboard.press("KeyF");
  await page.keyboard.press("Space");
  const initialCamX = (await readDiagnostics(page))?.cameraPosition.x ?? 0;

  await page.keyboard.down("KeyD");
  try {
    await expect
      .poll(async () => (await readDiagnostics(page))?.cameraPosition.x ?? 0, { timeout: 10_000 })
      .toBeGreaterThan(initialCamX + 0.5);
  } finally {
    await page.keyboard.up("KeyD");
  }

  await page.keyboard.press("KeyR");
  await expect
    .poll(async () => Math.abs((await readDiagnostics(page))?.cameraPosition.x ?? 99), {
      timeout: 10_000,
    })
    .toBeLessThan(0.6);

  await expect
    .poll(async () => (await readDiagnostics(page))?.tick ?? 0, { timeout: 10_000 })
    .toBeGreaterThan(15);
  const tickBeforeSwitch = (await readDiagnostics(page))?.tick ?? 0;

  await verifyExampleLevelHotkeys(page, tickBeforeSwitch);

  // Open hidden Dev Workbench via Backquote (`) shortcut
  await page.keyboard.press("Backquote");
  await expect(page.getByTestId("dev-workbench")).toBeVisible({ timeout: 10_000 });
  expect(await page.evaluate(() => window["__GREYBOXED_DEV__"]?.isOpen() ?? false)).toBe(true);
  await expect(page.getByTestId("workbench-root")).toBeVisible();

  await expect
    .poll(async () => (await getUiSdkSnapshot(page)).map((item) => item.label ?? ""), {
      timeout: 10_000,
    })
    .toEqual(expect.arrayContaining(["Level Select", "View Mode"]));

  const enterPlay = await actWithUiSdk(page, [
    { ref: "View Mode", action: "setValue", args: ["playtest"] },
  ]);
  expect(enterPlay.ok).toBe(true);

  await expect
    .poll(async () => (await getUiSdkSnapshot(page)).map((item) => item.label ?? ""), {
      timeout: 10_000,
    })
    .toContain("player-1");

  const selectPlayer = await actWithUiSdk(page, [
    { ref: "player-1", action: "setSelected", args: [true] },
  ]);
  expect(selectPlayer.ok).toBe(true);
  await expect(page.getByTestId("badge-player-1")).toHaveAttribute("data-selected", "");

  await verifyExampleWorkbenchSwitch(page);

  // Close back to clean release mode via Backquote (`)
  await page.keyboard.press("Backquote");
  await expect(page.getByTestId("dev-workbench")).toHaveCount(0);
  await expect(page.locator(".reticle")).toBeVisible();
  expect(await page.evaluate(() => window["__GREYBOXED_DEV__"]?.isOpen() ?? true)).toBe(false);
  expect(await page.evaluate(() => "__UI_SDK_AGENT__" in window)).toBe(false);
  expect(await page.evaluate(() => "__EDITOR_SPIKE_STATE__" in window)).toBe(false);

  // Open via console command window.__GREYBOXED_DEV__.open() and close cleanly
  await page.evaluate(async () => {
    await window["__GREYBOXED_DEV__"]?.open();
  });
  await expect(page.getByTestId("workbench-root")).toBeVisible({ timeout: 10_000 });
  await page.evaluate(() => {
    window["__GREYBOXED_DEV__"]?.close();
  });
  await expect(page.getByTestId("dev-workbench")).toHaveCount(0);

  const audioEl = page.getByTestId("hud-audio");
  await expect(audioEl).toHaveText(/^(on|off)$/);
  const initialAudioStatus = (await audioEl.textContent())?.trim();
  await page.keyboard.press("KeyM");
  if (initialAudioStatus === "on") {
    await expect(audioEl).toHaveText("muted");
    await page.keyboard.press("KeyM");
    await expect(audioEl).toHaveText("on");
  } else {
    await expect(audioEl).toHaveText("off");
  }

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
