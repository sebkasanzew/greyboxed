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
  readonly playerPosition: { readonly x: number; readonly y: number; readonly z: number } | null;
  readonly exportedJson: string;
  readonly lastGlbReport: {
    readonly byteLength: number;
    readonly nodeCount: number;
    readonly warningCount: number;
    readonly lossless: boolean;
  } | null;
}

function parseVec3(
  value: unknown,
): { readonly x: number; readonly y: number; readonly z: number } | null {
  if (typeof value !== "object" || value === null) return null;
  const x = Reflect.get(value, "x");
  const y = Reflect.get(value, "y");
  const z = Reflect.get(value, "z");
  return typeof x === "number" && typeof y === "number" && typeof z === "number"
    ? { x, y, z }
    : null;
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
    playerPosition: parseVec3(Reflect.get(raw, "playerPosition")),
    exportedJson: String(Reflect.get(raw, "exportedJson")),
    lastGlbReport: parseGlbReport(Reflect.get(raw, "lastGlbReport")),
  };
}

test("inspects levels read-only without any in-browser editing controls and switches presets", async ({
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

  await page.goto("/playground-editor.html");
  await expect(page.getByTestId("editor-canvas")).toBeVisible();
  await expect
    .poll(async () => (await readSpikeState(page))?.schemaValid ?? false, { timeout: 10_000 })
    .toBe(true);

  // Confirm ZERO in-browser editing/adding/deleting/nudge/snap controls exist
  const forbiddenIds = [
    "btn-add-platform",
    "btn-add-pillar",
    "btn-add-box",
    "btn-add-sphere",
    "btn-add-crate",
    "btn-duplicate",
    "btn-delete",
    "btn-generate",
    "select-grid-snap",
    "btn-spawn-y-plus",
    "btn-spawn-y-minus",
    "btn-import-json",
  ];
  await Promise.all(forbiddenIds.map((id) => expect(page.getByTestId(id)).toHaveCount(0)));
  await expect(page.getByTestId("json-textarea")).toHaveAttribute("readonly", "");

  // Inspect read-only outliner & gb_* custom properties across entity kinds
  await page.getByTestId("outliner-item-elevator-center").click();
  await expect(page.getByTestId("selected-id")).toHaveText("PLAT_elevator-center");
  await expect(page.getByTestId("custom-props-box")).toContainText("gb_platform_axis");
  await expect(page.getByTestId("custom-props-box")).toContainText("gb_platform_period");

  await page.getByTestId("outliner-item-goal-summit").click();
  await expect(page.getByTestId("selected-id")).toHaveText("TRIG_goal_goal-summit");
  await expect(page.getByTestId("custom-props-box")).toContainText("gb_trigger_kind");

  // Switch preset to catalog level and back to courtyard
  await page.getByTestId("select-level").selectOption("stepping-stones");
  await expect
    .poll(async () => (await readSpikeState(page))?.levelId ?? "", { timeout: 5_000 })
    .toBe("stepping-stones");
  expect((await readSpikeState(page))?.objectCount).toBe(6);
  expect((await readSpikeState(page))?.triggerCount).toBe(0);

  await page.getByTestId("select-level").selectOption("courtyard");
  await expect
    .poll(async () => (await readSpikeState(page))?.triggerCount ?? 0, { timeout: 5_000 })
    .toBe(3);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("guides export/import for Blender/Godot/UE5 with SVGs, round-trips .glb, and playtests", async ({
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

  await page.goto("/playground-editor.html");
  await expect
    .poll(async () => (await readSpikeState(page))?.schemaValid ?? false, { timeout: 10_000 })
    .toBe(true);

  // Open Export .glb… guided dialog and inspect all 3 DCC SVG guides
  await page.getByTestId("btn-open-export").click();
  const exportDialog = page.getByTestId("dialog-export-glb");
  await expect(exportDialog).toBeVisible();
  await expect(page.getByTestId("export-guide-body").locator("svg")).toBeVisible();
  await expect(page.getByTestId("export-guide-body")).toContainText("Custom Properties");

  await page.getByTestId("export-tab-godot").click();
  await expect(page.getByTestId("export-guide-body").locator("svg")).toBeVisible();
  await expect(page.getByTestId("export-guide-body")).toContainText("Metadata");

  await page.getByTestId("export-tab-ue5").click();
  await expect(page.getByTestId("export-guide-body").locator("svg")).toBeVisible();
  await expect(page.getByTestId("export-guide-body")).toContainText("100 cm");

  // Run Round-Trip Self-Test inside Export dialog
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

  // Switch away, open Import .glb… guided dialog (remembers UE5!), verify Blender/Godot/UE5 SVGs
  await page.getByTestId("select-level").selectOption("courtyard-pillars");
  await expect
    .poll(async () => (await readSpikeState(page))?.triggerCount ?? -1, { timeout: 5_000 })
    .toBe(0);

  await page.getByTestId("btn-open-import").click();
  const importDialog = page.getByTestId("dialog-import-glb");
  await expect(importDialog).toBeVisible();
  await expect(page.getByTestId("import-tab-ue5")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("import-guide-body").locator("svg")).toBeVisible();

  await page.getByTestId("import-tab-godot").click();
  await expect(page.getByTestId("import-guide-body").locator("svg")).toBeVisible();

  await page.getByTestId("import-tab-blender").click();
  await expect(page.getByTestId("import-guide-body").locator("svg")).toBeVisible();
  await expect(page.getByTestId("import-guide-body")).toContainText("Custom Properties");
  await expect(page.getByTestId("import-guide-body")).toContainText("+Y Up");

  // Import exported .glb and verify all 5S / 3T / 1P / 2D are preserved
  await page.getByTestId("input-import-glb").setInputFiles(downloadPath);
  await expect
    .poll(async () => (await readSpikeState(page))?.triggerCount ?? 0, { timeout: 10_000 })
    .toBe(3);

  const reimported = await readSpikeState(page);
  expect(reimported?.objectCount).toBe(5);
  expect(reimported?.platformCount).toBe(1);
  expect(reimported?.propCount).toBe(2);
  expect(reimported?.schemaValid).toBe(true);

  // Enter live Playtest mode and confirm physics advances cleanly
  await page.getByTestId("btn-toggle-playtest").click();
  await expect
    .poll(async () => (await readSpikeState(page))?.mode ?? "", { timeout: 5_000 })
    .toBe("playtest");
  await expect
    .poll(async () => (await readSpikeState(page))?.playtestTick ?? 0, { timeout: 10_000 })
    .toBeGreaterThan(2);

  await page.getByTestId("btn-toggle-playtest").click();
  await expect
    .poll(async () => (await readSpikeState(page))?.mode ?? "", { timeout: 5_000 })
    .toBe("inspect");

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
