import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";

interface SpikeStateSnapshot {
  readonly mode: string;
  readonly levelId: string;
  readonly selectedId: string | null;
  readonly objectCount: number;
  readonly propCount: number;
  readonly triggerCount: number;
  readonly platformCount: number;
  readonly schemaValid: boolean;
  readonly playtestTick: number;
  readonly exportedJson: string;
  readonly lastGlbReport: {
    readonly byteLength: number;
    readonly nodeCount: number;
    readonly warningCount: number;
    readonly lossless: boolean;
  } | null;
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
  if (typeof raw !== "object" || raw === null) return null;
  if (typeof Reflect.get(raw, "mode") !== "string") return null;
  const selectedRaw: unknown = Reflect.get(raw, "selectedId");
  return {
    mode: String(Reflect.get(raw, "mode")),
    levelId: String(Reflect.get(raw, "levelId")),
    selectedId: typeof selectedRaw === "string" ? selectedRaw : null,
    objectCount: Number(Reflect.get(raw, "objectCount")),
    propCount: Number(Reflect.get(raw, "propCount")),
    triggerCount: Number(Reflect.get(raw, "triggerCount")),
    platformCount: Number(Reflect.get(raw, "platformCount")),
    schemaValid: Reflect.get(raw, "schemaValid") === true,
    playtestTick: Number(Reflect.get(raw, "playtestTick")),
    exportedJson: String(Reflect.get(raw, "exportedJson")),
    lastGlbReport: parseGlbReport(Reflect.get(raw, "lastGlbReport")),
  };
}

async function selectLevelByClick(page: Page, targetId: string): Promise<void> {
  const trigger = page.getByTestId("select-level-trigger");
  await expect(trigger).toBeVisible();
  await trigger.click();
  const option = page.getByTestId(`select-level-option-${targetId}`);
  await expect(option).toBeVisible();
  await option.click();
  await expect
    .poll(async () => (await readSpikeState(page))?.levelId ?? "", { timeout: 10_000 })
    .toBe(targetId);
}

async function assertNoPairOverlap(page: Page, idA: string, idB: string): Promise<void> {
  const boxA = await page.getByTestId(idA).boundingBox();
  const boxB = await page.getByTestId(idB).boundingBox();
  expect(boxA).not.toBeNull();
  expect(boxB).not.toBeNull();
  if (boxA === null || boxB === null) return;
  const separated =
    boxA.x + boxA.width <= boxB.x + 1 ||
    boxB.x + boxB.width <= boxA.x + 1 ||
    boxA.y + boxA.height <= boxB.y + 1 ||
    boxB.y + boxB.height <= boxA.y + 1;
  expect(separated).toBe(true);
}

test("mounts default hybrid workbench without switcher, keeps level ui-select and outliner clickable", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/playground-editor.html");
  await expect(page.getByTestId("dev-workbench")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("variant-d-root")).toBeVisible();
  await Promise.all(
    ["prototype-switcher", "variant-a-root", "variant-b-root", "variant-c-root"].map((id) =>
      expect(page.getByTestId(id)).toHaveCount(0),
    ),
  );
  await expect
    .poll(async () => (await readSpikeState(page))?.schemaValid ?? false, { timeout: 10_000 })
    .toBe(true);

  // Confirm ZERO in-browser editing controls exist
  await Promise.all(
    ["btn-add-platform", "btn-delete", "btn-duplicate", "btn-generate"].map((id) =>
      expect(page.getByTestId(id)).toHaveCount(0),
    ),
  );

  // Real click on @ui-sdk/web <ui-select> at 1280x720
  await selectLevelByClick(page, "stepping-stones");
  expect((await readSpikeState(page))?.objectCount).toBe(6);
  await selectLevelByClick(page, "courtyard");
  expect((await readSpikeState(page))?.triggerCount).toBe(3);

  // Read-only outliner + gb_* inspection inside hybrid workbench popover
  await page.getByTestId("btn-outliner-popover").click();
  await page.getByTestId("outliner-item-elevator-center").click();
  await expect(page.getByTestId("selected-id")).toHaveText("PLAT_elevator-center");
  await expect(page.getByTestId("custom-props-box")).toContainText("gb_platform_axis");
  await page.keyboard.press("Escape");

  // Verify responsive clickability & zero overlap at narrow 820x720
  await page.setViewportSize({ width: 820, height: 720 });
  await assertNoPairOverlap(page, "island-rail-body", "island-top-body");
  await assertNoPairOverlap(page, "island-rail-body", "island-inspector-body");
  await selectLevelByClick(page, "stepping-stones");
  await selectLevelByClick(page, "courtyard");

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("guides Blender/Godot/UE5 export and round-trips .glb download + re-import", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  await page.goto("/?dev=1");
  await expect(page.getByTestId("variant-d-root")).toBeVisible({ timeout: 10_000 });
  await selectLevelByClick(page, "courtyard");

  // Open Export .glb… <ui-dialog> and inspect Blender/Godot/UE5 <ui-tabs> SVGs
  await page.getByTestId("btn-open-export").click();
  await expect(page.getByTestId("dialog-export-glb")).toBeVisible();
  await expect(page.getByTestId("export-guide-body").locator("svg")).toBeVisible();
  await expect(page.getByTestId("export-guide-body")).toContainText("Custom Properties");

  await page.getByTestId("export-tab-godot").click();
  await expect(page.getByTestId("export-guide-body")).toContainText("Metadata");

  await page.getByTestId("export-tab-ue5").click();
  await expect(page.getByTestId("export-guide-body")).toContainText("100 cm");

  // Round-Trip Self-Test reports LOSSLESS OK
  await page.getByTestId("btn-roundtrip-glb").click();
  await expect
    .poll(async () => (await readSpikeState(page))?.lastGlbReport?.lossless ?? false, {
      timeout: 10_000,
    })
    .toBe(true);
  await expect(page.getByTestId("export-dialog-status")).toContainText("LOSSLESS OK");

  // Download valid binary .glb (magic bytes 0x46546c67)
  const downloadPromise = page.waitForEvent("download");
  await page.getByTestId("btn-download-glb").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("courtyard.glb");
  const downloadPath = await download.path();
  expect(downloadPath).not.toBeNull();
  const glbBytes = await readFile(downloadPath);
  expect(glbBytes.readUInt32LE(0)).toBe(0x46546c67);
  await page.getByTestId("btn-close-export").click();

  // Verify Import .glb… remembers UE5 and re-imports the exported .glb cleanly
  await selectLevelByClick(page, "courtyard-pillars");
  expect((await readSpikeState(page))?.triggerCount).toBe(0);

  await page.getByTestId("btn-open-import").click();
  await expect(page.getByTestId("dialog-import-glb")).toBeVisible();
  await expect(page.getByTestId("import-guide-body").locator("svg")).toBeVisible();
  await expect(page.getByTestId("import-guide-body")).toContainText("100 cm");
  await page.getByTestId("import-tab-blender").click();
  await expect(page.getByTestId("import-guide-body")).toContainText("+Y Up");

  await page.getByTestId("input-import-glb").setInputFiles(downloadPath);
  await expect
    .poll(async () => (await readSpikeState(page))?.triggerCount ?? 0, { timeout: 10_000 })
    .toBe(3);

  const reimported = await readSpikeState(page);
  expect(reimported?.objectCount).toBe(5);
  expect(reimported?.platformCount).toBe(1);
  expect(reimported?.propCount).toBe(2);
  expect(reimported?.schemaValid).toBe(true);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("switches cleanly between inspect and playtest modes with advancing ticks", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  await page.goto("/?dev=1");
  await expect(page.getByTestId("variant-d-root")).toBeVisible({ timeout: 10_000 });
  await selectLevelByClick(page, "courtyard");

  await page.getByTestId("btn-toggle-playtest").click();
  await expect
    .poll(async () => (await readSpikeState(page))?.mode ?? "", { timeout: 5_000 })
    .toBe("playtest");
  await expect
    .poll(async () => (await readSpikeState(page))?.playtestTick ?? 0, { timeout: 10_000 })
    .toBeGreaterThan(2);

  await page.getByTestId("btn-mode-inspect").click();
  await expect
    .poll(async () => (await readSpikeState(page))?.mode ?? "", { timeout: 5_000 })
    .toBe("inspect");

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
