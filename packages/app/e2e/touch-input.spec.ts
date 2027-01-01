import { expect, type Page, test } from "@playwright/test";
import { attachRuntimeErrorCollectors } from "./helpers";

async function dispatchPointer(
  page: Page,
  selector: string,
  type: "pointerdown" | "pointermove" | "pointerup",
  pointerId: number,
  clientX: number,
  clientY: number,
  pointerType: "touch" | "mouse" = "touch",
): Promise<void> {
  await page.evaluate(
    ({ sel, evtType, id, x, y, pType }) => {
      const target = document.querySelector<HTMLElement>(sel);
      if (target === null) {
        throw new Error(`Missing element: ${sel}`);
      }
      target.dispatchEvent(
        new PointerEvent(evtType, {
          pointerType: pType,
          pointerId: id,
          clientX: x,
          clientY: y,
          bubbles: true,
          cancelable: true,
        }),
      );
    },
    { sel: selector, evtType: type, id: pointerId, x: clientX, y: clientY, pType: pointerType },
  );
}

async function getElementCenter(page: Page, testId: string): Promise<{ x: number; y: number }> {
  const box = await page.getByTestId(testId).boundingBox();
  if (box === null) {
    throw new Error(`Missing bounding box for ${testId}`);
  }
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function tapTouchControl(page: Page, testId: string, pointerId: number): Promise<void> {
  const selector = `[data-testid="${testId}"]`;
  const center = await getElementCenter(page, testId);
  await dispatchPointer(page, selector, "pointerdown", pointerId, center.x, center.y);
  await dispatchPointer(page, selector, "pointerup", pointerId, center.x, center.y);
}

async function readCamX(page: Page): Promise<number> {
  return page.evaluate(() => {
    const raw: unknown = Reflect.get(window, "__GREYBOXED_SCENE_DIAGNOSTICS__");
    if (typeof raw !== "object" || raw === null) return 0;
    const cam: unknown = Reflect.get(raw, "cameraPosition");
    if (typeof cam !== "object" || cam === null) return 0;
    const x: unknown = Reflect.get(cam, "x");
    return typeof x === "number" ? x : 0;
  });
}

async function dragStickRightAndAssertMove(page: Page): Promise<void> {
  const selector = '[data-testid="touch-stick-move"]';
  const center = await getElementCenter(page, "touch-stick-move");
  const initialX = await readCamX(page);

  await dispatchPointer(page, selector, "pointerdown", 2, center.x, center.y);
  await dispatchPointer(page, selector, "pointermove", 2, center.x + 48, center.y);
  try {
    await expect
      .poll(async () => readCamX(page), { timeout: 10_000 })
      .toBeGreaterThan(initialX + 0.5);
  } finally {
    await dispatchPointer(page, selector, "pointerup", 2, center.x + 48, center.y);
  }
}

async function dragLookPadRightAndAssertYawMove(page: Page): Promise<void> {
  const selector = '[data-testid="touch-pad-look"]';
  const box = await page.getByTestId("touch-pad-look").boundingBox();
  if (box === null) throw new Error("Missing bounding box for touch-pad-look");
  const startX = box.x + box.width * 0.3;
  const startY = box.y + box.height * 0.3;
  await dispatchPointer(page, selector, "pointerdown", 4, startX, startY);
  await dispatchPointer(page, selector, "pointermove", 4, startX + 120, startY);
  await dispatchPointer(page, selector, "pointerup", 4, startX + 120, startY);

  const initialX = await readCamX(page);
  await page.keyboard.down("KeyW");
  try {
    await expect
      .poll(async () => readCamX(page), { timeout: 10_000 })
      .toBeGreaterThan(initialX + 0.5);
  } finally {
    await page.keyboard.up("KeyW");
  }
}

test("reveals touch overlay on touch pointerdown, drives stick/look/jump, and reports telemetry-input", async ({
  page,
}) => {
  const { consoleErrors, pageErrors } = attachRuntimeErrorCollectors(page);
  await page.goto("/");

  await expect
    .poll(async () => {
      return page.evaluate(() => {
        const raw: unknown = Reflect.get(window, "__GREYBOXED_SCENE_DIAGNOSTICS__");
        if (typeof raw !== "object" || raw === null) return 0;
        const tickVal: unknown = Reflect.get(raw, "tick");
        return typeof tickVal === "number" ? tickVal : 0;
      });
    })
    .toBeGreaterThan(5);

  const overlay = page.getByTestId("touch-controls");
  await expect(overlay).toBeHidden();

  await tapTouchControl(page, "game-canvas", 1);
  await expect(overlay).toBeVisible();

  await dragStickRightAndAssertMove(page);
  await dragLookPadRightAndAssertYawMove(page);

  // Open Dev Workbench -> playtest mode and verify telemetry-input + jump event
  await page.keyboard.press("Backquote");
  await expect(page.getByTestId("workbench-root")).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("btn-toggle-playtest").click();
  await expect(page.getByTestId("telemetry-input")).toBeVisible();
  await expect(page.getByTestId("telemetry-event")).toHaveText("none");

  await tapTouchControl(page, "touch-btn-jump", 5);
  await expect(page.getByTestId("telemetry-event")).toHaveText(/^(jumped|landed)@\d+$/, {
    timeout: 10_000,
  });
  await tapTouchControl(page, "touch-btn-interact", 6);
  await expect(page.getByTestId("telemetry-input")).toHaveText("touch");

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("serves /examples/input-showcase.html cleanly and supports desktop mouse testing of touch stick", async ({
  page,
}) => {
  const { consoleErrors, pageErrors } = attachRuntimeErrorCollectors(page);
  await page.goto("/examples/input-showcase.html");

  const activePill = page.getByTestId("showcase-active-source");
  await expect(activePill).toContainText("keyboard");
  await expect(page.getByTestId("showcase-touch-stage")).toBeVisible();
  await expect(page.getByTestId("touch-controls")).toBeVisible();

  const center = await getElementCenter(page, "touch-stick-move");
  await dispatchPointer(
    page,
    '[data-testid="touch-stick-move"]',
    "pointerdown",
    10,
    center.x,
    center.y,
    "mouse",
  );
  await dispatchPointer(
    page,
    '[data-testid="touch-stick-move"]',
    "pointermove",
    10,
    center.x + 40,
    center.y,
    "mouse",
  );
  await expect(activePill).toContainText("touch");
  await dispatchPointer(
    page,
    '[data-testid="touch-stick-move"]',
    "pointerup",
    10,
    center.x + 40,
    center.y,
    "mouse",
  );

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
