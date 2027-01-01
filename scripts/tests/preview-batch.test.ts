import type * as ChildProcess from "node:child_process";
import type * as Playwright from "@playwright/test";
import { describe, expect, it, vi } from "vitest";

const spawnMock = vi.hoisted(() => vi.fn());
const launchMock = vi.hoisted(() => vi.fn());

vi.mock("node:child_process", async (importOriginal) => {
  const actual = await importOriginal<typeof ChildProcess>();
  return { ...actual, spawn: spawnMock };
});

vi.mock("@playwright/test", async (importOriginal) => {
  const actual = await importOriginal<typeof Playwright>();
  return {
    ...actual,
    chromium: { ...actual.chromium, launch: launchMock },
  };
});

import { previewGlbAssets } from "../assets-preview.ts";
import { normalizeConcurrency, runWithConcurrency } from "../lib/concurrency.ts";

describe("runWithConcurrency", () => {
  it("returns empty array without invoking worker for empty inputs", async () => {
    const worker = vi.fn(async (n: number) => n);
    expect(await runWithConcurrency([], 2, worker)).toEqual([]);
    expect(worker).not.toHaveBeenCalled();
  });

  it("rejects non-positive and non-integer concurrency values", async () => {
    const invalidValues = [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY];
    for (const invalid of invalidValues) {
      expect(() => normalizeConcurrency(invalid)).toThrow(RangeError);
    }
    await Promise.all(
      invalidValues.map((invalid) =>
        expect(runWithConcurrency([1], invalid, async (n) => n)).rejects.toThrow(RangeError),
      ),
    );
  });

  it("bounds active workers and preserves input order", async () => {
    const items = [40, 10, 30, 5, 20];
    let active = 0;
    let maxActive = 0;

    const results = await runWithConcurrency(items, 2, async (delayMs, index) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      active -= 1;
      return `${index}:${delayMs}`;
    });

    expect(maxActive).toBe(2);
    expect(results).toEqual(["0:40", "1:10", "2:30", "3:5", "4:20"]);
  });

  it("stops scheduling new work after a failure and waits for in-flight workers", async () => {
    const started: number[] = [];
    let siblingSettled = false;

    const promise = runWithConcurrency([1, 2, 3, 4], 2, async (id) => {
      started.push(id);
      if (id === 1) {
        await new Promise((resolve) => setTimeout(resolve, 10));
        throw new Error("boom");
      }
      await new Promise((resolve) => setTimeout(resolve, 35));
      siblingSettled = true;
      return id;
    });

    await expect(promise).rejects.toThrow("boom");
    expect(started).toEqual([1, 2]);
    expect(siblingSettled).toBe(true);
  });
});

describe("previewGlbAssets", () => {
  it("returns [] without starting Vite or Chromium for empty batches", async () => {
    spawnMock.mockClear();
    launchMock.mockClear();

    expect(await previewGlbAssets([])).toEqual([]);
    expect(spawnMock).not.toHaveBeenCalled();
    expect(launchMock).not.toHaveBeenCalled();
  });

  it("rejects invalid concurrency before starting Vite or Chromium", async () => {
    spawnMock.mockClear();
    launchMock.mockClear();

    await expect(
      previewGlbAssets(["assets/raw/props/crate/crate.glb"], { concurrency: 0 }),
    ).rejects.toThrow(RangeError);
    expect(spawnMock).not.toHaveBeenCalled();
    expect(launchMock).not.toHaveBeenCalled();
  });
});
