import { expect, type Page, test } from "@playwright/test";

interface VisualSceneDiagnostics {
  readonly tick: number;
  readonly triangles: number;
  readonly cameraPosition: { readonly x: number; readonly y: number; readonly z: number };
  readonly playerClearance: number | null;
  readonly isBlank: boolean;
}

const PLAYER_ENTITY_ID = "player-1";
const COURTYARD_CRATE_ASSET = "/assets/props/crate/crate.glb";

function trackErrors(page: Page): {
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readNum(obj: Record<string, unknown>, key: string): number | null {
  const value = obj[key];
  return typeof value === "number" ? value : null;
}

function readPlayerClearance(entities: unknown): number | null {
  if (!Array.isArray(entities)) return null;
  const entry = entities.find((item) => isRecord(item) && item["id"] === PLAYER_ENTITY_ID);
  return isRecord(entry) ? readNum(entry, "groundClearanceMeters") : null;
}

function readVec3(
  value: unknown,
): { readonly x: number; readonly y: number; readonly z: number } | null {
  if (!isRecord(value)) return null;
  const x = readNum(value, "x");
  const y = readNum(value, "y");
  const z = readNum(value, "z");
  return x === null || y === null || z === null ? null : { x, y, z };
}

function parseSceneDiagnostics(raw: unknown): VisualSceneDiagnostics | null {
  if (!isRecord(raw)) return null;
  const tick = readNum(raw, "tick");
  const triangles = readNum(raw, "triangles");
  const cameraPosition = readVec3(raw["cameraPosition"]);
  const fb = raw["framebuffer"];
  if (tick === null || triangles === null || cameraPosition === null || !isRecord(fb)) return null;
  const isBlank = fb["isBlank"];
  if (typeof isBlank !== "boolean") return null;
  return {
    tick,
    triangles,
    cameraPosition,
    playerClearance: readPlayerClearance(raw["entities"]),
    isBlank,
  };
}

async function readSceneDiagnostics(page: Page): Promise<VisualSceneDiagnostics | null> {
  const raw: unknown = await page.evaluate(() =>
    Reflect.get(window, "__GREYBOXED_SCENE_DIAGNOSTICS__"),
  );
  return parseSceneDiagnostics(raw);
}

function isPlayerGrounded(clearance: number | null): boolean {
  return typeof clearance === "number" && clearance >= -0.08 && clearance <= 0.15;
}

async function waitForStableFrame(
  page: Page,
  options: { readonly minTick: number; readonly requireGrounded: boolean },
): Promise<void> {
  await expect(page.getByTestId("game-canvas")).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
  });

  await expect
    .poll(
      async () => {
        const d = await readSceneDiagnostics(page);
        if (d === null || d.isBlank || d.triangles <= 0 || d.tick < options.minTick) return false;
        return options.requireGrounded ? isPlayerGrounded(d.playerClearance) : true;
      },
      { timeout: 10_000 },
    )
    .toBe(true);

  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let previousKey = "";
        let stableCount = 0;
        let frames = 0;
        const step = (): void => {
          frames += 1;
          const raw: unknown = Reflect.get(window, "__GREYBOXED_SCENE_DIAGNOSTICS__");
          let key = "missing";
          if (typeof raw === "object" && raw !== null) {
            const triangles = Reflect.get(raw, "triangles");
            const cam: unknown = Reflect.get(raw, "cameraPosition");
            if (typeof cam === "object" && cam !== null) {
              const x = Number(Reflect.get(cam, "x")).toFixed(3);
              const y = Number(Reflect.get(cam, "y")).toFixed(3);
              const z = Number(Reflect.get(cam, "z")).toFixed(3);
              key = `${String(triangles)}:${x},${y},${z}`;
            } else {
              key = String(triangles);
            }
          }
          if (key === previousKey && key !== "missing") {
            stableCount += 1;
          } else {
            previousKey = key;
            stableCount = 0;
          }
          if (stableCount >= 4 || frames >= 40) {
            resolve();
            return;
          }
          window.requestAnimationFrame(step);
        };
        window.requestAnimationFrame(step);
      }),
  );
}

async function openCourtyardWorkbench(page: Page): Promise<void> {
  await page.goto("/?dev=1");
  await expect(page.getByTestId("workbench-root")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("island-inspector-body")).toBeVisible();
  await expect(page.getByTestId("island-status-body")).toBeHidden();

  await page.getByTestId("select-level-trigger").click();
  const crateResponse = page.waitForResponse(
    (response) => response.url().includes(COURTYARD_CRATE_ASSET) && response.status() === 200,
    { timeout: 10_000 },
  );
  await page.getByTestId("select-level-option-courtyard").click();
  await crateResponse;
  await expect(page.getByTestId("select-level-trigger")).toContainText("Courtyard");
  await waitForStableFrame(page, { minTick: 0, requireGrounded: false });
}

test("release-default baseline", async ({ page }) => {
  const { consoleErrors, pageErrors } = trackErrors(page);

  await page.goto("/");
  await expect(page.locator(".reticle")).toBeVisible();
  await expect(page.getByTestId("dev-workbench")).toHaveCount(0);
  await expect(page.getByTestId("hud-runtime")).toHaveCount(0);
  await expect(page.locator(".scene-entity-badge")).toHaveCount(0);

  await waitForStableFrame(page, { minTick: 1, requireGrounded: true });
  await expect(page).toHaveScreenshot("release-default.png");

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("dev-workbench-inspect baseline", async ({ page }) => {
  const { consoleErrors, pageErrors } = trackErrors(page);

  await openCourtyardWorkbench(page);
  await expect(page).toHaveScreenshot("dev-workbench-inspect.png");

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("dev-workbench-schema-popover baseline", async ({ page }) => {
  const { consoleErrors, pageErrors } = trackErrors(page);

  await openCourtyardWorkbench(page);
  await page.getByTestId("btn-health-popover").click();
  const schemaPop = page.getByTestId("schema-popover-content");
  await expect(schemaPop).toBeVisible();
  await expect(schemaPop.getByTestId("schema-badge")).toBeVisible();
  await expect(schemaPop.getByTestId("lint-badge")).toBeVisible();
  await expect(schemaPop.getByTestId("btn-copy-json")).toBeVisible();
  await waitForStableFrame(page, { minTick: 0, requireGrounded: false });

  await expect(page).toHaveScreenshot("dev-workbench-schema-popover.png");

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
