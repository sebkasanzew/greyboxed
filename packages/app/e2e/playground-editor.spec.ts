import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";

interface SpikeStateSnapshot {
  readonly mode: string;
  readonly selectedId: string | null;
  readonly objectCount: number;
  readonly propCount: number;
  readonly triggerCount: number;
  readonly platformCount: number;
  readonly schemaValid: boolean;
  readonly lintFindings: readonly unknown[];
  readonly playtestTick: number;
  readonly playerPosition: { readonly x: number; readonly y: number; readonly z: number } | null;
  readonly exportedJson: string;
  readonly lastGlbReport: {
    readonly byteLength: number;
    readonly nodeCount: number;
    readonly warningCount: number;
    readonly lossless: boolean;
  } | null;
}

function hasValidFields(raw: object): boolean {
  const checks = [
    typeof Reflect.get(raw, "mode") === "string",
    typeof Reflect.get(raw, "objectCount") === "number",
    typeof Reflect.get(raw, "propCount") === "number",
    typeof Reflect.get(raw, "triggerCount") === "number",
    typeof Reflect.get(raw, "platformCount") === "number",
    typeof Reflect.get(raw, "schemaValid") === "boolean",
    Array.isArray(Reflect.get(raw, "lintFindings")),
    typeof Reflect.get(raw, "playtestTick") === "number",
    typeof Reflect.get(raw, "exportedJson") === "string",
  ];
  return checks.every(Boolean);
}

function parseGlbReport(value: unknown): SpikeStateSnapshot["lastGlbReport"] {
  if (typeof value !== "object" || value === null) return null;
  const byteLength = Reflect.get(value, "byteLength");
  const nodeCount = Reflect.get(value, "nodeCount");
  const warningCount = Reflect.get(value, "warningCount");
  const lossless = Reflect.get(value, "lossless");
  return typeof byteLength === "number" &&
    typeof nodeCount === "number" &&
    typeof warningCount === "number" &&
    typeof lossless === "boolean"
    ? { byteLength, nodeCount, warningCount, lossless }
    : null;
}

async function readSpikeState(page: Page): Promise<SpikeStateSnapshot | null> {
  const raw: unknown = await page.evaluate(() => Reflect.get(window, "__EDITOR_SPIKE_STATE__"));
  if (typeof raw !== "object" || raw === null || !hasValidFields(raw)) {
    return null;
  }
  const selectedRaw: unknown = Reflect.get(raw, "selectedId");
  const rawLint: unknown = Reflect.get(raw, "lintFindings");
  return {
    mode: String(Reflect.get(raw, "mode")),
    selectedId: typeof selectedRaw === "string" ? selectedRaw : null,
    objectCount: Number(Reflect.get(raw, "objectCount")),
    propCount: Number(Reflect.get(raw, "propCount")),
    triggerCount: Number(Reflect.get(raw, "triggerCount")),
    platformCount: Number(Reflect.get(raw, "platformCount")),
    schemaValid: Reflect.get(raw, "schemaValid") === true,
    lintFindings: Array.isArray(rawLint) ? rawLint : [],
    playtestTick: Number(Reflect.get(raw, "playtestTick")),
    playerPosition: parseVec3(Reflect.get(raw, "playerPosition")),
    exportedJson: String(Reflect.get(raw, "exportedJson")),
    lastGlbReport: parseGlbReport(Reflect.get(raw, "lastGlbReport")),
  };
}

function parseVec3(
  value: unknown,
): { readonly x: number; readonly y: number; readonly z: number } | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const x = Reflect.get(value, "x");
  const y = Reflect.get(value, "y");
  const z = Reflect.get(value, "z");
  return typeof x === "number" && typeof y === "number" && typeof z === "number"
    ? { x, y, z }
    : null;
}

test("authors a level, nudges objects, playtests live physics, and exports valid JSON", async ({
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

  await page.goto("/playground-editor.html");

  await expect(page.getByTestId("editor-canvas")).toBeVisible();
  await expect
    .poll(async () => (await readSpikeState(page))?.schemaValid ?? false, { timeout: 10_000 })
    .toBe(true);

  await page.getByTestId("select-preset").selectOption("crate-courtyard");
  await page.getByTestId("input-seed").fill("42");
  await page.getByTestId("btn-generate").click();

  await expect
    .poll(async () => (await readSpikeState(page))?.propCount ?? 0, { timeout: 5_000 })
    .toBe(6);

  const countBeforeAdd = (await readSpikeState(page))?.objectCount ?? 0;
  await page.getByTestId("btn-add-platform").click();
  await expect
    .poll(async () => (await readSpikeState(page))?.objectCount ?? 0, { timeout: 5_000 })
    .toBe(countBeforeAdd + 1);

  await page
    .getByTestId("entity-list")
    .getByRole("button", { name: /platform-1/ })
    .click();
  await expect(page.getByTestId("selected-id")).toHaveText("platform-1");

  const posXInput = page.getByTestId("input-pos-x");
  const initialPlatformX = Number.parseFloat(await posXInput.inputValue());
  await page.getByTestId("nudge-x-plus").click();
  await expect
    .poll(async () => Number.parseFloat(await posXInput.inputValue()), { timeout: 5_000 })
    .toBeGreaterThan(initialPlatformX);

  await page.getByTestId("btn-toggle-playtest").click();
  await expect
    .poll(async () => (await readSpikeState(page))?.mode ?? "", { timeout: 5_000 })
    .toBe("playtest");

  await expect
    .poll(async () => (await readSpikeState(page))?.playtestTick ?? 0, { timeout: 10_000 })
    .toBeGreaterThan(2);

  const startPosX = (await readSpikeState(page))?.playerPosition?.x ?? 0;
  await page.keyboard.down("KeyD");
  await page.keyboard.press("Space");
  try {
    await expect
      .poll(async () => (await readSpikeState(page))?.playtestTick ?? 0, { timeout: 10_000 })
      .toBeGreaterThan(5);
    await expect
      .poll(async () => (await readSpikeState(page))?.playerPosition?.x ?? 0, { timeout: 10_000 })
      .toBeGreaterThan(startPosX + 0.25);
  } finally {
    await page.keyboard.up("KeyD");
  }

  await page.getByTestId("btn-toggle-playtest").click();
  await expect
    .poll(async () => (await readSpikeState(page))?.mode ?? "", { timeout: 5_000 })
    .toBe("edit");

  const finalState = await readSpikeState(page);
  expect(finalState?.schemaValid).toBe(true);
  const parsedJson: unknown = JSON.parse(finalState?.exportedJson ?? "{}");
  expect(typeof parsedJson).toBe("object");
  expect(parsedJson).not.toBeNull();

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("exports a valid glTF .glb, re-imports it losslessly, and playtests it", async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  await page.goto("/playground-editor.html");
  await expect
    .poll(async () => (await readSpikeState(page))?.schemaValid ?? false, { timeout: 10_000 })
    .toBe(true);

  await page.getByTestId("select-preset").selectOption("courtyard");
  await page.getByTestId("btn-generate").click();
  await expect
    .poll(async () => (await readSpikeState(page))?.triggerCount ?? 0, { timeout: 5_000 })
    .toBe(3);

  const before = await readSpikeState(page);
  expect(before?.objectCount).toBe(5);
  expect(before?.platformCount).toBe(1);
  expect(before?.propCount).toBe(2);

  await page.getByTestId("btn-roundtrip-glb").click();
  await expect
    .poll(async () => (await readSpikeState(page))?.lastGlbReport?.lossless ?? false, {
      timeout: 10_000,
    })
    .toBe(true);
  await expect(page.getByTestId("glb-status")).toContainText("LOSSLESS OK");

  const downloadPromise = page.waitForEvent("download");
  await page.getByTestId("btn-export-glb").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("courtyard.glb");
  const downloadPath = await download.path();
  expect(downloadPath).not.toBeNull();
  const glbBytes = await readFile(downloadPath);
  // glTF 2.0 binary magic header is ASCII "glTF" (0x46546C67 little-endian).
  expect(glbBytes.readUInt32LE(0)).toBe(0x46546c67);

  // Switch away to a different preset, then re-import the exported .glb!
  await page.getByTestId("select-preset").selectOption("spiral-tower");
  await page.getByTestId("btn-generate").click();
  await expect
    .poll(async () => (await readSpikeState(page))?.triggerCount ?? -1, { timeout: 5_000 })
    .toBe(0);

  await page.getByTestId("input-import-glb").setInputFiles(downloadPath);
  await expect
    .poll(async () => (await readSpikeState(page))?.triggerCount ?? 0, { timeout: 10_000 })
    .toBe(3);

  const reimported = await readSpikeState(page);
  expect(reimported?.objectCount).toBe(5);
  expect(reimported?.platformCount).toBe(1);
  expect(reimported?.propCount).toBe(2);
  expect(reimported?.schemaValid).toBe(true);

  await page.getByTestId("btn-toggle-playtest").click();
  await expect
    .poll(async () => (await readSpikeState(page))?.playtestTick ?? 0, { timeout: 10_000 })
    .toBeGreaterThan(2);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
