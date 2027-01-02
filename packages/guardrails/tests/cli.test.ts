import { describe, expect, it } from "vitest";
import { formatTierOutput, parseTier } from "../src/cli.js";
import type { TierReport } from "../src/index.js";

describe("guardrails CLI helpers", () => {
  it("parses valid tiers and defaults to full", () => {
    expect(parseTier([])).toBe("full");
    expect(parseTier(["--tier", "fast"])).toBe("fast");
    expect(parseTier(["--tier", "deep", "--json"])).toBe("deep");
    expect(() => parseTier(["--tier", "bogus"])).toThrow(/Invalid --tier/);
  });

  it("formats reports as human text or JSON including override warnings", () => {
    const report: TierReport = {
      ok: true,
      tier: "full",
      cwd: "/tmp/example",
      durationMs: 42,
      overrides: [{ rule: "health.maxFileLines", reason: "migration", acknowledgeWeakening: true }],
      checks: [
        {
          name: "lint",
          status: "pass",
          exitCode: 0,
          durationMs: 12,
          diagnosticCount: 0,
          summary: "ok",
          diagnostics: [],
        },
        {
          name: "determinism",
          status: "skip",
          exitCode: 0,
          durationMs: 0,
          diagnosticCount: 0,
          summary: "No determinism command configured",
          diagnostics: [],
        },
      ],
      diagnostics: [],
    };

    const human = formatTierOutput(report, false);
    expect(human).toContain("OK   lint");
    expect(human).toContain("SKIP determinism");
    expect(human).toContain("1 active override(s)");

    const json = formatTierOutput(report, true);
    expect(JSON.parse(json)).toMatchObject({ ok: true, tier: "full" });
  });
});
