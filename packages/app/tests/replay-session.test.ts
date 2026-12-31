import { DEFAULT_LEVEL_CONFIG, type LevelConfigInput } from "@greyboxed/contracts";
import { hashSnapshot, ReplayMismatchError } from "@greyboxed/sim";
import { describe, expect, it } from "vitest";
import {
  compareReplays,
  createDemoReplays,
  type ReplayComparison,
  ReplayTimelineSession,
} from "../src/replay-session";

function assertTicksMatchByteForByte(
  baseline: ReplayTimelineSession,
  candidate: ReplayTimelineSession,
  comparison: ReplayComparison,
  lastMatchingTick: number,
): void {
  for (let t = 0; t <= lastMatchingTick; t += 1) {
    const row = comparison.tickComparisons[t];
    expect(row?.tick).toBe(t);
    expect(row?.hashA).toBe(row?.hashB);
    expect(row?.diverged).toBe(false);
    expect(JSON.stringify(baseline.getSnapshotAt(t))).toBe(
      JSON.stringify(candidate.getSnapshotAt(t)),
    );
    for (const delta of comparison.entityDeltasAt(t)) {
      expect(delta.deltaMeters).toBe(0);
      expect(delta.deltaSpeed).toBe(0);
    }
  }
}

describe("createDemoReplays and ReplayTimelineSession", () => {
  it("diverges at exact snapshot tick 75 with ticks 0..74 matching byte-for-byte", async () => {
    const demo = createDemoReplays();
    const baseline = await ReplayTimelineSession.create(demo.baseline);
    const candidate = await ReplayTimelineSession.create(demo.candidate);
    const comparison = compareReplays(baseline, candidate);

    expect(demo.baseline.frames).toHaveLength(180);
    expect(baseline.maxTick).toBe(180);
    expect(baseline.snapshots).toHaveLength(181);
    expect(comparison.firstDivergentTick).toBe(75);
    assertTicksMatchByteForByte(baseline, candidate, comparison, 74);

    const row75 = comparison.tickComparisons[75];
    expect(row75?.diverged).toBe(true);
    expect(row75?.hashA).not.toBe(row75?.hashB);
  });

  it("reports spatial deltas, lifecycle events, and cache metrics", async () => {
    const demo = createDemoReplays();
    const baseline = await ReplayTimelineSession.create(demo.baseline);
    const candidate = await ReplayTimelineSession.create(demo.candidate);
    const comparison = compareReplays(baseline, candidate);

    const playerDelta = comparison.entityDeltasAt(120).find((d) => d.id === "player-1");
    expect(playerDelta?.deltaMeters).toBeGreaterThan(0.5);
    expect(playerDelta?.deltaSpeed).toBeGreaterThan(0);

    const eventTypes = new Set(baseline.allEvents.map((ev) => ev.type));
    expect(eventTypes.has("jumped")).toBe(true);
    expect(eventTypes.has("landed")).toBe(true);
    expect(eventTypes.has("world_reset")).toBe(true);

    expect(baseline.metrics.fullBuildMs).toBeGreaterThanOrEqual(0);
    expect(baseline.metrics.perTickStepMs).toBeGreaterThanOrEqual(0);
    expect(baseline.metrics.snapshotJsonBytesPerTick).toBeGreaterThan(50);
    expect(baseline.metrics.keyframeSeekMs).toBeGreaterThanOrEqual(0);
  });

  it("reports null firstDivergentTick when comparing a replay against itself", async () => {
    const demo = createDemoReplays();
    const baseline = await ReplayTimelineSession.create(demo.baseline);
    const duplicate = await ReplayTimelineSession.create(demo.baseline);
    const comparison = compareReplays(baseline, duplicate);

    expect(comparison.firstDivergentTick).toBeNull();
    expect(comparison.tickComparisons.every((entry) => !entry.diverged)).toBe(true);
  });

  it("re-simulates identically to the full snapshot cache on seekViaResim", async () => {
    const demo = createDemoReplays();
    const baseline = await ReplayTimelineSession.create(demo.baseline);

    const resim = await baseline.seekViaResim(75);
    expect(resim.snapshot.tick).toBe(75);
    expect(hashSnapshot(resim.snapshot)).toBe(baseline.getHashAt(75));
    expect(resim.elapsedMs).toBeGreaterThanOrEqual(0);

    const resimStart = await baseline.seekViaResim(0);
    expect(resimStart.snapshot.tick).toBe(0);
    expect(hashSnapshot(resimStart.snapshot)).toBe(baseline.getHashAt(0));
  });

  it("throws ReplayMismatchError when levelId does not match the active level", async () => {
    const demo = createDemoReplays();
    const wrongLevel: Partial<LevelConfigInput> = {
      ...DEFAULT_LEVEL_CONFIG,
      id: "other-level",
    };
    await expect(ReplayTimelineSession.create(demo.baseline, wrongLevel)).rejects.toThrow(
      ReplayMismatchError,
    );
  });

  it("clamps snapshot, hash, and event lookups cleanly to valid tick bounds", async () => {
    const demo = createDemoReplays();
    const baseline = await ReplayTimelineSession.create(demo.baseline);

    expect(baseline.getSnapshotAt(-5).tick).toBe(0);
    expect(baseline.getSnapshotAt(999).tick).toBe(baseline.maxTick);
    expect(baseline.getHashAt(-1)).toBe(baseline.getHashAt(0));
    expect(baseline.getHashAt(999)).toBe(baseline.getHashAt(baseline.maxTick));
    expect(baseline.getEventsAt(-1)).toEqual([]);
    expect(baseline.getEventsAt(999)).toEqual([]);
  });
});
