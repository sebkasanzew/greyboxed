import { describe, expect, it } from "vitest";
import { intentsEqual, maxSnapshotPositionError, sampleDuelBots } from "../src/rollback-duel-bots";
import { runLatencyMatrix, runSingleLatencyCase } from "../src/rollback-matrix";
import { RollbackSession } from "../src/rollback-session";

describe("RollbackSession", () => {
  it("achieves zero desyncs in rollback mode across 60/120/200ms RTT with jitter and measurable rollbacks", async () => {
    const cases = await Promise.all(
      [60, 120, 200].map((rttMs) =>
        runSingleLatencyCase(
          { mode: "rollback", rttMs, jitterMs: 20, inputDelayTicks: 1, seed: 2026 },
          240,
        ),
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
    }
  });

  it("accumulates desyncs and position error in naive-predict mode", async () => {
    const metrics = await runSingleLatencyCase(
      { mode: "naive-predict", rttMs: 120, jitterMs: 20, inputDelayTicks: 1, seed: 2026 },
      240,
    );
    expect(metrics.rollbackCount).toBe(0);
    expect(metrics.desyncCount).toBeGreaterThan(0);
    expect(metrics.maxOracleErrorMeters).toBeGreaterThan(0.1);
  });

  it("maintains zero desyncs in lockstep mode while incurring stall ticks under latency", async () => {
    const metrics = await runSingleLatencyCase(
      { mode: "lockstep", rttMs: 120, jitterMs: 20, inputDelayTicks: 1, seed: 2026 },
      180,
    );
    expect(metrics.desyncCount).toBe(0);
    expect(metrics.rollbackCount).toBe(0);
    expect(metrics.stallTicks).toBeGreaterThan(0);
  });

  it("reduces rollback count when input delay increases and tracks live oracle snapshots", async () => {
    let clock = 100;
    const session = await RollbackSession.create(
      { mode: "rollback", rttMs: 120, jitterMs: 20, inputDelayTicks: 0, seed: 42 },
      { now: () => (clock += 0.5) },
    );
    try {
      let sawRollback = false;
      for (let t = 0; t < 120; t += 1) {
        const inputs = sampleDuelBots(t);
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

    const delay0 = await runSingleLatencyCase(
      { mode: "rollback", rttMs: 120, jitterMs: 0, inputDelayTicks: 0, seed: 2026 },
      180,
    );
    const delay2 = await runSingleLatencyCase(
      { mode: "rollback", rttMs: 120, jitterMs: 0, inputDelayTicks: 2, seed: 2026 },
      180,
    );
    expect(delay0.desyncCount).toBe(0);
    expect(delay2.desyncCount).toBe(0);
    expect(delay2.totalRollbackTicks).toBeLessThan(delay0.totalRollbackTicks);
  });

  it("runs the full automated latency matrix cleanly", async () => {
    const matrix = await runLatencyMatrix(180);
    expect(matrix).toHaveLength(9);
    for (const row of matrix) {
      if (row.mode === "rollback" || row.mode === "lockstep") {
        expect(row.desyncCount).toBe(0);
      } else {
        expect(row.desyncCount).toBeGreaterThan(0);
      }
    }
  });
});
