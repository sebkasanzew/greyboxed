import type { Seed } from "@greyboxed/contracts";

const MULBERRY_INCREMENT = 0x6d2b_79f5;
const UINT32_MODULO = 4_294_967_296;

/** Deterministic Mulberry32 PRNG supporting snapshot cursor save and restore. */
export class SeededPrng {
  private state: number;

  constructor(initialSeed: Seed) {
    this.state = initialSeed >>> 0;
  }

  reset(nextSeed: Seed): void {
    this.state = nextSeed >>> 0;
  }

  get stateCursor(): number {
    return this.state;
  }

  restoreStateCursor(cursor: number): void {
    if (!Number.isInteger(cursor) || cursor < 0 || cursor > 0xffff_ffff) {
      throw new RangeError(
        `PRNG state cursor must be a uint32 integer, received ${String(cursor)}`,
      );
    }
    this.state = cursor >>> 0;
  }

  nextUint32(): number {
    this.state = (this.state + MULBERRY_INCREMENT) >>> 0;
    let value = this.state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return (value ^ (value >>> 14)) >>> 0;
  }

  nextFloat(): number {
    return this.nextUint32() / UINT32_MODULO;
  }

  nextRange(min: number, max: number): number {
    if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) {
      throw new RangeError(`Invalid range [${String(min)}, ${String(max)}]`);
    }
    return min + this.nextFloat() * (max - min);
  }
}
