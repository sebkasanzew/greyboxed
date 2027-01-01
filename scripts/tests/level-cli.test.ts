import { describe, expect, it } from "vitest";
import { parseFlagCliArgs } from "../lib/workspace-hooks.ts";

describe("level CLI arg parser", () => {
  it("parses positional argument and allowed flags", () => {
    const parsed = parseFlagCliArgs(
      ["courtyard", "--out", "assets/levels/courtyard.glb"],
      ["--out"],
      "usage",
    );
    expect(parsed.positional).toBe("courtyard");
    expect(parsed.flags.get("--out")).toBe("assets/levels/courtyard.glb");
  });

  it("rejects missing positional, unknown flags, and missing flag values", () => {
    expect(() => parseFlagCliArgs(["--out", "a.glb"], ["--out"], "usage")).toThrow(/usage/);
    expect(() => parseFlagCliArgs(["a.glb", "--bogus"], ["--out"], "usage")).toThrow(/Unexpected/);
    expect(() => parseFlagCliArgs(["a.glb", "--out"], ["--out"], "usage")).toThrow(/Missing value/);
  });
});
