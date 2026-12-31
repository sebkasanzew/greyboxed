import { expect, type Page, test } from "@playwright/test";
import {
  attachRuntimeErrorCollectors,
  parsePositionX,
  trackHudEventHistory,
  waitForSimulationReady,
} from "./helpers";

async function dispatchTouchPointer(
  page: Page,
  selector: string,
  type: "pointerdown" | "pointermove" | "pointerup",
  pointerId: number,
  clientX: number,
  clientY: number,
): Promise<void> {
  await page.evaluate(
    ({ sel, evtType, id, x, y }) => {
      const target = document.querySelector<HTMLElement>(sel);
      if (target === null) {
        throw new Error(`Missing element: ${sel}`);
      }
      target.dispatchEvent(
        new PointerEvent(evtType, {
          pointerType: "touch",
          pointerId: id,
          clientX: x,
          clientY: y,
          bubbles: true,
          cancelable: true,
        }),
      );
    },
    { sel: selector, evtType: type, id: pointerId, x: clientX, y: clientY },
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
  await dispatchTouchPointer(page, selector, "pointerdown", pointerId, center.x, center.y);
  await dispatchTouchPointer(page, selector, "pointerup", pointerId, center.x, center.y);
}

async function dragStickRightAndAssertMove(page: Page): Promise<void> {
  const selector = '[data-testid="touch-stick-move"]';
  const center = await getElementCenter(page, "touch-stick-move");
  const posEl = page.getByTestId("hud-pos");
  const initialX = parsePositionX((await posEl.textContent()) ?? "0");

  await dispatchTouchPointer(page, selector, "pointerdown", 2, center.x, center.y);
  await dispatchTouchPointer(page, selector, "pointermove", 2, center.x + 48, center.y);
  try {
    await expect
      .poll(async () => parsePositionX((await posEl.textContent()) ?? "0"), {
        timeout: 10_000,
      })
      .toBeGreaterThan(initialX + 0.5);
  } finally {
    await dispatchTouchPointer(page, selector, "pointerup", 2, center.x + 48, center.y);
  }
}

async function dragLookPadRightAndAssertYawMove(page: Page): Promise<void> {
  const selector = '[data-testid="touch-pad-look"]';
  const box = await page.getByTestId("touch-pad-look").boundingBox();
  if (box === null) {
    throw new Error("Missing bounding box for touch-pad-look");
  }
  const startX = box.x + box.width * 0.3;
  const startY = box.y + box.height * 0.3;
  await dispatchTouchPointer(page, selector, "pointerdown", 4, startX, startY);
  await dispatchTouchPointer(page, selector, "pointermove", 4, startX + 120, startY);
  await dispatchTouchPointer(page, selector, "pointerup", 4, startX + 120, startY);

  const posEl = page.getByTestId("hud-pos");
  const initialX = parsePositionX((await posEl.textContent()) ?? "0");
  await page.keyboard.down("KeyW");
  try {
    await expect
      .poll(async () => parsePositionX((await posEl.textContent()) ?? "0"), {
        timeout: 10_000,
      })
      .toBeGreaterThan(initialX + 0.5);
  } finally {
    await page.keyboard.up("KeyW");
  }
}

test("reveals touch overlay on touch pointerdown and handles virtual stick, look pad, and jump", async ({
  page,
}) => {
  const { consoleErrors, pageErrors } = attachRuntimeErrorCollectors(page);
  await page.goto("/");
  await waitForSimulationReady(page);
  await trackHudEventHistory(page);

  const overlay = page.getByTestId("touch-controls");
  await expect(overlay).toBeHidden();

  await tapTouchControl(page, "game-canvas", 1);
  await expect(overlay).toBeVisible();

  await dragStickRightAndAssertMove(page);
  await dragLookPadRightAndAssertYawMove(page);
  await tapTouchControl(page, "touch-btn-jump", 3);

  const eventEl = page.getByTestId("hud-event");
  await expect
    .poll(async () => (await eventEl.getAttribute("data-event-history")) ?? "", {
      timeout: 10_000,
    })
    .toContain("jumped@");

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
