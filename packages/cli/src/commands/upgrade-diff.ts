import type { UnifiedDiffResult } from "./upgrade-types.ts";

interface DiffOp {
  readonly kind: "equal" | "delete" | "insert";
  readonly text: string;
}

interface HunkWindow {
  readonly start: number;
  readonly end: number;
}

const MAX_LCS_CELLS = 160_000;

function splitLines(text: string): readonly string[] {
  if (text.length === 0) return [];
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

function computeLcsTable(before: readonly string[], after: readonly string[]): Int32Array {
  const m = before.length;
  const n = after.length;
  const width = n + 1;
  const dp = new Int32Array((m + 1) * width);
  for (let i = m - 1; i >= 0; i -= 1) {
    const bLine = before[i];
    for (let j = n - 1; j >= 0; j -= 1) {
      const idx = i * width + j;
      if (bLine === after[j]) {
        dp[idx] = (dp[idx + width + 1] ?? 0) + 1;
      } else {
        const down = dp[idx + width] ?? 0;
        const right = dp[idx + 1] ?? 0;
        dp[idx] = down >= right ? down : right;
      }
    }
  }
  return dp;
}

function pushRangeOps(
  ops: DiffOp[],
  lines: readonly string[],
  from: number,
  kind: "delete" | "insert",
): void {
  for (let k = from; k < lines.length; k += 1) {
    ops.push({ kind, text: lines[k] ?? "" });
  }
}

function backtrackLcs(
  before: readonly string[],
  after: readonly string[],
  dp: Int32Array,
): readonly DiffOp[] {
  const width = after.length + 1;
  const ops: DiffOp[] = [];
  let i = 0;
  let j = 0;
  const score = (r: number, c: number): number => dp[r * width + c] ?? 0;
  while (i < before.length && j < after.length) {
    const bLine = before[i] ?? "";
    const aLine = after[j] ?? "";
    if (bLine === aLine) {
      ops.push({ kind: "equal", text: bLine });
      i += 1;
      j += 1;
    } else if (score(i + 1, j) >= score(i, j + 1)) {
      ops.push({ kind: "delete", text: bLine });
      i += 1;
    } else {
      ops.push({ kind: "insert", text: aLine });
      j += 1;
    }
  }
  pushRangeOps(ops, before, i, "delete");
  pushRangeOps(ops, after, j, "insert");
  return ops;
}

function buildCoreOps(before: readonly string[], after: readonly string[]): readonly DiffOp[] {
  if (before.length * after.length > MAX_LCS_CELLS) {
    return [
      ...before.map((text): DiffOp => ({ kind: "delete", text })),
      ...after.map((text): DiffOp => ({ kind: "insert", text })),
    ];
  }
  return backtrackLcs(before, after, computeLcsTable(before, after));
}

function buildEditScript(before: readonly string[], after: readonly string[]): readonly DiffOp[] {
  const minLen = Math.min(before.length, after.length);
  let prefix = 0;
  while (prefix < minLen && before[prefix] === after[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < minLen - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  const head = before.slice(0, prefix).map((text): DiffOp => ({ kind: "equal", text }));
  const core = buildCoreOps(
    before.slice(prefix, before.length - suffix),
    after.slice(prefix, after.length - suffix),
  );
  const tail = before
    .slice(before.length - suffix)
    .map((text): DiffOp => ({ kind: "equal", text }));
  return [...head, ...core, ...tail];
}

function collectHunkWindows(ops: readonly DiffOp[], contextLines: number): readonly HunkWindow[] {
  const windows: HunkWindow[] = [];
  for (let i = 0; i < ops.length; i += 1) {
    if (ops[i]?.kind === "equal") continue;
    const nextStart = Math.max(0, i - contextLines);
    const nextEnd = Math.min(ops.length, i + contextLines + 1);
    const prev = windows.at(-1);
    if (prev && nextStart <= prev.end) {
      windows[windows.length - 1] = { start: prev.start, end: nextEnd };
    } else {
      windows.push({ start: nextStart, end: nextEnd });
    }
  }
  return windows;
}

const formatRange = (start: number, count: number): string =>
  count === 0 ? `${Math.max(0, start - 1)},0` : `${start},${count}`;

function formatHunk(
  ops: readonly DiffOp[],
  win: HunkWindow,
): { readonly lines: readonly string[]; readonly additions: number; readonly deletions: number } {
  let oldLine = 1;
  let newLine = 1;
  for (let i = 0; i < win.start; i += 1) {
    const kind = ops[i]?.kind;
    if (kind !== "insert") oldLine += 1;
    if (kind !== "delete") newLine += 1;
  }
  let oldCount = 0;
  let newCount = 0;
  let additions = 0;
  let deletions = 0;
  const body: string[] = [];
  for (let i = win.start; i < win.end; i += 1) {
    const op = ops[i];
    if (!op) continue;
    if (op.kind === "equal") {
      oldCount += 1;
      newCount += 1;
      body.push(` ${op.text}`);
    } else if (op.kind === "delete") {
      oldCount += 1;
      deletions += 1;
      body.push(`-${op.text}`);
    } else {
      newCount += 1;
      additions += 1;
      body.push(`+${op.text}`);
    }
  }
  const header = `@@ -${formatRange(oldLine, oldCount)} +${formatRange(newLine, newCount)} @@`;
  return { lines: [header, ...body], additions, deletions };
}

export function createUnifiedDiff(
  relativePath: string,
  before: string,
  after: string,
  contextLines = 3,
): UnifiedDiffResult {
  if (before === after) {
    return { diff: "", additions: 0, deletions: 0, hunkCount: 0, hasChanges: false };
  }
  const ops = buildEditScript(splitLines(before), splitLines(after));
  const windows = collectHunkWindows(ops, contextLines);
  if (windows.length === 0) {
    return { diff: "", additions: 0, deletions: 0, hunkCount: 0, hasChanges: false };
  }
  const output: string[] = [
    before.length === 0 ? "--- /dev/null" : `--- a/${relativePath}`,
    `+++ b/${relativePath}`,
  ];
  let additions = 0;
  let deletions = 0;
  for (const win of windows) {
    const hunk = formatHunk(ops, win);
    additions += hunk.additions;
    deletions += hunk.deletions;
    output.push(...hunk.lines);
  }
  return {
    diff: `${output.join("\n")}\n`,
    additions,
    deletions,
    hunkCount: windows.length,
    hasChanges: true,
  };
}
