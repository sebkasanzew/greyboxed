import type { LevelConfig } from "@greyboxed/contracts";

function normalizeValue(value: unknown): unknown {
  if (typeof value === "number") {
    return Math.abs(value) < 1e-6 ? 0 : Math.round(value * 100_000) / 100_000;
  }
  if (Array.isArray(value)) {
    return value.map(normalizeValue);
  }
  if (typeof value === "object" && value !== null) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).toSorted()) {
      const entry: unknown = Reflect.get(value, key);
      if (entry !== undefined) {
        out[key] = normalizeValue(entry);
      }
    }
    return out;
  }
  return value;
}

function diffArrays(
  path: string,
  expected: readonly unknown[],
  actual: readonly unknown[],
  diffs: string[],
): void {
  if (expected.length !== actual.length) {
    diffs.push(`${path}.length: expected ${expected.length}, got ${actual.length}`);
    return;
  }
  for (let i = 0; i < expected.length; i += 1) {
    collectDiffs(`${path}[${i}]`, expected[i], actual[i], diffs);
  }
}

function diffObjects(path: string, expected: object, actual: object, diffs: string[]): void {
  const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
  for (const key of [...keys].toSorted()) {
    const childPath = path ? `${path}.${key}` : key;
    collectDiffs(childPath, Reflect.get(expected, key), Reflect.get(actual, key), diffs);
  }
}

function isPlainObject(value: unknown): value is object {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function diffNumbers(path: string, expected: number, actual: number, diffs: string[]): void {
  if (Math.abs(expected - actual) > 1e-4) {
    diffs.push(`${path}: expected ${expected}, got ${actual}`);
  }
}

function collectDiffs(path: string, expected: unknown, actual: unknown, diffs: string[]): void {
  if (diffs.length >= 25 || expected === actual) return;
  if (typeof expected === "number" && typeof actual === "number") {
    diffNumbers(path, expected, actual, diffs);
    return;
  }
  if (Array.isArray(expected) && Array.isArray(actual)) {
    diffArrays(path, expected, actual, diffs);
    return;
  }
  if (isPlainObject(expected) && isPlainObject(actual)) {
    diffObjects(path, expected, actual, diffs);
    return;
  }
  diffs.push(`${path}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

/** Returns human-readable structural differences between two {@link LevelConfig} objects. */
export function diffLevels(expected: LevelConfig, actual: LevelConfig): readonly string[] {
  const diffs: string[] = [];
  collectDiffs("", normalizeValue(expected), normalizeValue(actual), diffs);
  return diffs;
}
