import { seed } from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import { SeededPrng } from "../src";

describe("SeededPrng", () => {
  it("matches golden Mulberry32 uint32 and float values for seed 1337", () => {
    const prng = new SeededPrng(seed(1337));
    const expectedUint32 = [792042790, 815997621, 3480950701, 2764880138, 1850162886];
    const actualUint32 = expectedUint32.map(() => prng.nextUint32());
    expect(actualUint32).toEqual(expectedUint32);

    prng.reset(seed(1337));
    expect(prng.nextFloat()).toBeCloseTo(792042790 / 4_294_967_296, 12);
    expect(prng.nextFloat()).toBeCloseTo(815997621 / 4_294_967_296, 12);
  });

  it("handles uint32 edge seeds (0 and > 2^31) and maps ranges accurately", () => {
    const zero = new SeededPrng(seed(0));
    expect(zero.nextUint32()).toBe(1144304738);

    const highSeed = seed(0x8000_0001);
    const high = new SeededPrng(highSeed);
    const firstHigh = high.nextUint32();
    expect(firstHigh).toBeGreaterThanOrEqual(0);
    high.reset(highSeed);
    expect(high.nextUint32()).toBe(firstHigh);

    const prng = new SeededPrng(seed(42));
    const val = prng.nextRange(10, 20);
    expect(val).toBeGreaterThanOrEqual(10);
    expect(val).toBeLessThan(20);
    expect(prng.nextRange(5, 5)).toBe(5);
  });

  it("rejects invalid ranges with descriptive error", () => {
    const prng = new SeededPrng(seed(1));
    expect(() => prng.nextRange(10, 5)).toThrow(/Invalid range/);
    expect(() => prng.nextRange(Number.NaN, 5)).toThrow(/Invalid range/);
    expect(() => prng.nextRange(0, Number.POSITIVE_INFINITY)).toThrow(/Invalid range/);
  });
});
