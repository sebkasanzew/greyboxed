import {
  findMatchingClose,
  nextSignificant,
  prevSignificant,
  scanTokens,
  type Token,
} from "./js-token-scan.ts";

interface FallowStripResult {
  readonly content: string;
  readonly removedLines: readonly string[];
}

interface RemovalSpan {
  readonly start: number;
  readonly end: number;
  readonly label: string;
}

interface Frame {
  readonly kind: "{" | "[";
  readonly index: number;
  readonly close: number;
}

const isExamplePathLiteral = (value: string): boolean => {
  const normalized = value.replace(/^\.\//, "");
  return normalized === "packages/app/examples" || normalized.startsWith("packages/app/examples/");
};

const depthDelta = (tok: Token): number => {
  if (tok.kind !== "punct") return 0;
  if (tok.raw === "{" || tok.raw === "[") return 1;
  if (tok.raw === "}" || tok.raw === "]") return -1;
  return 0;
};

function readColonStringValue(
  tokens: readonly Token[],
  keyIdx: number,
  objClose: number,
): string | null {
  const colon = nextSignificant(tokens, keyIdx + 1, objClose);
  if (tokens[colon]?.raw !== ":") return null;
  const val = nextSignificant(tokens, colon + 1, objClose);
  const valTok = val === -1 ? undefined : tokens[val];
  return valTok?.kind === "string" ? valTok.value : null;
}

function getPropertyString(
  tokens: readonly Token[],
  objOpen: number,
  objClose: number,
  key: string,
): string | null {
  let depth = 0;
  for (let i = objOpen + 1; i < objClose; i += 1) {
    const tok = tokens[i];
    if (tok === undefined || tok.kind === "comment") continue;
    const delta = depthDelta(tok);
    if (delta !== 0) {
      depth += delta;
      continue;
    }
    const isKey = depth === 0 && (tok.kind === "other" || tok.kind === "string");
    if (isKey && tok.value === key) return readColonStringValue(tokens, i, objClose);
  }
  return null;
}

function hasExamplePatternInObject(tokens: readonly Token[], open: number, close: number): boolean {
  for (let i = open + 1; i < close; i += 1) {
    const tok = tokens[i];
    if (tok?.kind === "string" && isExamplePathLiteral(tok.value)) return true;
  }
  return false;
}

function isRemovableExampleObject(tokens: readonly Token[], open: number, close: number): boolean {
  if (getPropertyString(tokens, open, close, "from") === "examples") return true;
  return (
    getPropertyString(tokens, open, close, "name") === "examples" &&
    hasExamplePatternInObject(tokens, open, close)
  );
}

function lineBounds(
  source: string,
  index: number,
): { readonly start: number; readonly end: number } {
  const prevNl = source.lastIndexOf("\n", Math.max(0, index - 1));
  const nextNl = source.indexOf("\n", index);
  return {
    start: prevNl === -1 ? 0 : prevNl + 1,
    end: nextNl === -1 ? source.length : nextNl + 1,
  };
}

function wholeLineSpan(
  source: string,
  firstStart: number,
  lastEnd: number,
  label: string,
): RemovalSpan | null {
  const startLine = lineBounds(source, firstStart);
  const endLine = lineBounds(source, Math.max(firstStart, lastEnd - 1));
  const onlyIndentBefore = /^[ \t]*$/.test(source.slice(startLine.start, firstStart));
  const onlyTailAfter = /^[ \t]*,?[ \t]*(?:\/\/.*|\/\*.*\*\/[ \t]*)?\r?\n?$/.test(
    source.slice(lastEnd, endLine.end),
  );
  if (!onlyIndentBefore || !onlyTailAfter) return null;
  const dropPrevNl = startLine.start > 0 && endLine.end === source.length && !source.endsWith("\n");
  const eolLen = source[startLine.start - 2] === "\r" ? 2 : 1;
  return {
    start: dropPrevNl ? startLine.start - eolLen : startLine.start,
    end: endLine.end,
    label,
  };
}

function skipHorizontalSpace(source: string, from: number): number {
  let pos = from;
  while (pos < source.length && (source[pos] === " " || source[pos] === "\t")) pos += 1;
  return pos;
}

function commaTokenAt(tokens: readonly Token[], idx: number): Token | undefined {
  const tok = idx === -1 ? undefined : tokens[idx];
  return tok?.raw === "," ? tok : undefined;
}

function inlineSpan(
  source: string,
  tokens: readonly Token[],
  bounds: readonly [number, number, number, number],
): RemovalSpan {
  const [elemFirst, elemLast, arrayOpen, arrayClose] = bounds;
  const firstStart = tokens[elemFirst]?.start ?? 0;
  const lastEnd = tokens[elemLast]?.end ?? firstStart;
  const label = source.slice(firstStart, lastEnd);
  const nextComma = commaTokenAt(tokens, nextSignificant(tokens, elemLast + 1, arrayClose));
  if (nextComma !== undefined) {
    return { start: firstStart, end: skipHorizontalSpace(source, nextComma.end), label };
  }
  const prevComma = commaTokenAt(tokens, prevSignificant(tokens, elemFirst - 1, arrayOpen + 1));
  if (prevComma !== undefined) return { start: prevComma.start, end: lastEnd, label };
  return { start: firstStart, end: lastEnd, label };
}

function computeRemoval(
  source: string,
  tokens: readonly Token[],
  bounds: readonly [number, number, number, number],
): RemovalSpan {
  const firstStart = tokens[bounds[0]]?.start ?? 0;
  const lastEnd = tokens[bounds[1]]?.end ?? firstStart;
  const label = source.slice(firstStart, lastEnd);
  return wholeLineSpan(source, firstStart, lastEnd, label) ?? inlineSpan(source, tokens, bounds);
}

function matchObjectRemoval(
  source: string,
  tokens: readonly Token[],
  i: number,
  top: Frame,
): RemovalSpan | null {
  const close = findMatchingClose(tokens, i);
  if (close === -1 || !isRemovableExampleObject(tokens, i, close)) return null;
  return computeRemoval(source, tokens, [i, close, top.index, top.close]);
}

function matchRemovalAt(
  source: string,
  tokens: readonly Token[],
  i: number,
  top: Frame | undefined,
): RemovalSpan | null {
  const tok = tokens[i];
  if (tok === undefined || top?.kind !== "[") return null;
  if (tok.kind === "string") {
    return isExamplePathLiteral(tok.value)
      ? computeRemoval(source, tokens, [i, i, top.index, top.close])
      : null;
  }
  return tok.raw === "{" ? matchObjectRemoval(source, tokens, i, top) : null;
}

function updateStack(tokens: readonly Token[], i: number, stack: Frame[]): void {
  const tok = tokens[i];
  if (tok?.kind !== "punct") return;
  if (tok.raw !== "{" && tok.raw !== "[") return;
  const close = findMatchingClose(tokens, i);
  if (close !== -1) stack.push({ kind: tok.raw, index: i, close });
}

function findNextRemovalSpan(source: string): RemovalSpan | null {
  const tokens = scanTokens(source);
  const stack: Frame[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i]?.kind === "comment") continue;
    const top = stack.at(-1);
    if (top !== undefined && i === top.close) {
      stack.pop();
      continue;
    }
    const removal = matchRemovalAt(source, tokens, i, top);
    if (removal !== null) return removal;
    updateStack(tokens, i, stack);
  }
  return null;
}

export function stripExamplesFromFallowConfig(source: string): FallowStripResult {
  let content = source;
  const removedLines: string[] = [];
  for (let guard = 0; guard < 500; guard += 1) {
    const span = findNextRemovalSpan(content);
    if (span === null) break;
    removedLines.push(span.label);
    content = content.slice(0, span.start) + content.slice(span.end);
  }
  const stale = scanTokens(content)
    .filter((tok) => tok.kind === "string" && tok.value.includes("packages/app/examples"))
    .map((tok) => tok.raw);
  if (stale.length > 0) {
    throw new Error(
      `Refusing to rewrite fallow.config.ts: stale packages/app/examples reference(s) remain: ${stale.join(", ")}`,
    );
  }
  return { content, removedLines };
}
