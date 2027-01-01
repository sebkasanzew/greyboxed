import { ARENA_HALF_EXTENT } from "@greyboxed/sim";
import { describe, expect, it } from "vitest";
import {
  extractBotPositions,
  runRollbackVerification,
  runSingleRollbackCase,
  sampleDuelBots,
} from "../examples/rollback-duel-bots";
import { intentsEqual, maxSnapshotPositionError, RollbackSession } from "../src/rollback-session";

describe("RollbackSession", () => {
  it("achieves zero desyncs across 60/120/200ms RTT with jitter and measurable rollbacks", async () => {
    const cases = await Promise.all(
      [60, 120, 200].map((rttMs) =>
        runSingleRollbackCase({ rttMs, jitterMs: 20, inputDelayTicks: 1, seed: 2026 }, 240),
      ),
    );
    for (const metrics of cases) {
      expect(metrics.desyncCount).toBe(0);
      expect(metrics.oracleErrorMeters).toBe(0);
      expect(metrics.maxOracleErrorMeters).toBe(0);
      expect(metrics.rollbackCount).toBeGreaterThan(0);
      expect(metrics.totalRollbackTicks).toBeGreaterThan(0);
      expect(metrics.maxRollbackDepth).toBeGreaterThanOrEqual(1);
      expect(metrics.bytesPerSnapshot).toBeGreaterThan(100);
      expect(metrics.avgRollbackMs).toBeGreaterThanOrEqual(0);
      expect(metrics.avgRollbackMs).toBeLessThan(15);
      expect(metrics.stayedInBounds).toBe(true);
      expect(metrics.maxAbsCoordMeters).toBeLessThanOrEqual(ARENA_HALF_EXTENT);
      expect(metrics.minYMeters).toBeGreaterThanOrEqual(0);
    }
  });

  it("keeps both bots inside the arena with zero desyncs across 600 ticks", async () => {
    const metrics = await runSingleRollbackCase(
      { rttMs: 120, jitterMs: 20, inputDelayTicks: 1, seed: 2026 },
      600,
    );
    expect(metrics.desyncCount).toBe(0);
    expect(metrics.stayedInBounds).toBe(true);
    expect(metrics.maxAbsCoordMeters).toBeLessThanOrEqual(ARENA_HALF_EXTENT);
    expect(metrics.minYMeters).toBeGreaterThanOrEqual(0);
  });

  it("reduces rollback count when input delay increases and tracks live oracle snapshots", async () => {
    let clock = 100;
    const session = await RollbackSession.create(
      { rttMs: 120, jitterMs: 20, inputDelayTicks: 0, seed: 42 },
      { now: () => (clock += 0.5) },
    );
    try {
      let sawRollback = false;
      for (let t = 0; t < 120; t += 1) {
        const inputs = sampleDuelBots(t, extractBotPositions(session.getSnapshot()));
        const outcome = session.advanceFrame(inputs.peerA, inputs.peerB);
        if (outcome.didRollback) {
          sawRollback = true;
        }
      }
      expect(sawRollback).toBe(true);
      const metrics = session.getMetrics();
      expect(metrics.desyncCount).toBe(0);
      expect(metrics.avgRollbackMs).toBeGreaterThan(0);
      expect(session.getSnapshot().entities).toHaveLength(3);
      expect(session.getOracleSnapshot().entities).toHaveLength(3);

      const err = maxSnapshotPositionError(session.getSnapshot(), session.getOracleSnapshot());
      expect(err).toBeGreaterThanOrEqual(0);
      expect(intentsEqual(sampleDuelBots(0).peerA, sampleDuelBots(0).peerA)).toBe(true);
    } finally {
      session.dispose();
    }

    const delay0 = await runSingleRollbackCase(
      { rttMs: 120, jitterMs: 0, inputDelayTicks: 0, seed: 2026 },
      180,
    );
    const delay2 = await runSingleRollbackCase(
      { rttMs: 120, jitterMs: 0, inputDelayTicks: 2, seed: 2026 },
      180,
    );
    expect(delay0.desyncCount).toBe(0);
    expect(delay2.desyncCount).toBe(0);
    expect(delay2.totalRollbackTicks).toBeLessThan(delay0.totalRollbackTicks);
  });

  it("runs the rollback verification suite cleanly with zero desyncs", async () => {
    const results = await runRollbackVerification(180);
    expect(results).toHaveLength(5);
    for (const row of results) {
      expect(row.desyncCount).toBe(0);
      expect(row.stayedInBounds).toBe(true);
    }
  });
});
