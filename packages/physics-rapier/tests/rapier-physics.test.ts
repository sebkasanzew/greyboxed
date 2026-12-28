import { runPhysicsContract } from "@greyboxed/contracts/testing";
import { describe, expect, it } from "vitest";
import { createRapierPhysics, RAPIER_ADAPTER_IDENTITY } from "../src";

runPhysicsContract("rapier3d-deterministic", createRapierPhysics);

describe("RAPIER_ADAPTER_IDENTITY", () => {
  it("declares deterministic adapter id and version", () => {
    expect(RAPIER_ADAPTER_IDENTITY).toEqual({
      id: "rapier3d-deterministic",
      version: "0.21.0",
    });
  });
});
