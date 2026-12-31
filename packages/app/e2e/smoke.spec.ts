import { expect, type Page, test } from "@playwright/test";

interface BrowserSceneDiagnostics {
  readonly triangles: number;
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
  }
}

const PLAYER_ENTITY_ID = "player-1";

async function assertSceneDiagnosticsHealthy(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => window["__GREYBOXED_SCENE_DIAGNOSTICS__"] !== undefined), {
      timeout: 10_000,
    })
    .toBe(true);
  const diagnostics = await page.evaluate(() => window["__GREYBOXED_SCENE_DIAGNOSTICS__"]);
  if (diagnostics === undefined) {
    throw new Error("Scene diagnostics should be populated after rendering");
  }
  expect(diagnostics.framebuffer?.isBlank).toBe(false);
  expect(diagnostics.visibleEntityIds).toContain(PLAYER_ENTITY_ID);
  expect(diagnostics.triangles).toBeGreaterThan(0);

  const playerDiagnostic = diagnostics.entities.find((entry) => entry.id === PLAYER_ENTITY_ID);
  if (playerDiagnostic === undefined || playerDiagnostic.groundClearanceMeters === null) {
    throw new Error("Player diagnostic with non-null ground clearance should exist");
  }
  expect(playerDiagnostic.groundClearanceMeters).toBeGreaterThanOrEqual(-0.08);
  expect(playerDiagnostic.groundClearanceMeters).toBeLessThanOrEqual(0.15);
}

function parsePositionX(text: string): number {
  const first = text.split(",")[0]?.trim() ?? "";
  return Number.parseFloat(first);
}

async function trackHudEventHistory(page: Page): Promise<void> {
  await page.evaluate(() => {
    const target = document.querySelector<HTMLElement>('[data-testid="hud-event"]');
    if (target === null) {
      throw new Error("Missing hud-event element");
    }
    const events: string[] = [];
    const record = (): void => {
      const text = target.textContent?.trim() ?? "";
      if (text !== "" && events.at(-1) !== text) {
        events.push(text);
        target.dataset["eventHistory"] = events.join("|");
      }
    };
    record();
    const observer = new MutationObserver(record);
    observer.observe(target, { characterData: true, childList: true, subtree: true });
  });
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
    .poll(async () => Number.parseInt((await ticksEl.textContent()) ?? "0", 10), {
      timeout: 10_000,
    })
    .toBeGreaterThan(5);
  await expect(page.getByTestId("hud-grounded")).toHaveText("yes", { timeout: 10_000 });
  await assertSceneDiagnosticsHealthy(page);

  await trackHudEventHistory(page);
  const eventEl = page.getByTestId("hud-event");

  await page.keyboard.press("Space");
  await expect
    .poll(async () => (await eventEl.getAttribute("data-event-history")) ?? "", {
      timeout: 10_000,
    })
    .toContain("jumped@");

  const posEl = page.getByTestId("hud-pos");
  const initialX = parsePositionX((await posEl.textContent()) ?? "0");

  await page.keyboard.down("KeyD");
  try {
    await expect
      .poll(async () => parsePositionX((await posEl.textContent()) ?? "0"), {
        timeout: 10_000,
      })
      .toBeGreaterThan(initialX + 0.5);
  } finally {
    await page.keyboard.up("KeyD");
  }

  await page.keyboard.press("KeyR");
  await expect
    .poll(async () => Math.abs(parsePositionX((await posEl.textContent()) ?? "99")), {
      timeout: 10_000,
    })
    .toBeLessThan(0.5);
  await expect
    .poll(async () => (await eventEl.getAttribute("data-event-history")) ?? "", {
      timeout: 10_000,
    })
    .toContain("reset@");

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
