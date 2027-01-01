import { describe, expect, it } from "vitest";
import { verifyDeterminism } from "../check-determinism.ts";

describe("verifyDeterminism", () => {
  it("reports ok with matching 8-char hex hashes across seeds for a short tick count", async () => {
    const report = await verifyDeterminism({
      seeds: [42, 1337],
      ticksPerSeed: 20,
    });

    expect(report.ok).toBe(true);
    expect(report.ticksPerSeed).toBe(20);
    expect(report.physicsRuntime.id).toBe("rapier3d-deterministic");
    expect(report.elapsedMs).toBeGreaterThanOrEqual(0);
    expect(report.seeds).toHaveLength(2);
    for (const entry of report.seeds) {
      expect(entry.hash).toMatch(/^[0-9a-f]{8}$/);
      expect(entry.replayMatches).toBe(true);
    }
    expect(report.seeds[0]?.seed).toBe(42);
    expect(report.seeds[1]?.seed).toBe(1337);
    expect(report.seeds[0]?.hash).not.toBe(report.seeds[1]?.hash);
  });

  it("rejects non-positive tick counts", async () => {
    await expect(verifyDeterminism({ seeds: [42], ticksPerSeed: 0 })).rejects.toThrow(
      /ticksPerSeed/,
    );
  });
});
