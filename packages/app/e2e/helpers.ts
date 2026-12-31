import { expect, type Page } from "@playwright/test";

export function parsePositionX(text: string): number {
  const first = text.split(",")[0]?.trim() ?? "";
  return Number.parseFloat(first);
}

export function attachRuntimeErrorCollectors(page: Page): {
  readonly consoleErrors: string[];
  readonly pageErrors: string[];
} {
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

  return { consoleErrors, pageErrors };
}

export async function waitForSimulationReady(page: Page): Promise<void> {
  const ticksEl = page.getByTestId("hud-ticks");
  await expect
    .poll(async () => Number.parseInt((await ticksEl.textContent()) ?? "0", 10), {
      timeout: 10_000,
    })
    .toBeGreaterThan(5);
  await expect(page.getByTestId("hud-grounded")).toHaveText("yes", { timeout: 10_000 });
}

export async function trackHudEventHistory(page: Page): Promise<void> {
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
