export interface Token {
  readonly kind: "string" | "comment" | "punct" | "other";
  readonly start: number;
  readonly end: number;
  readonly raw: string;
  readonly value: string;
}

function readStringToken(source: string, start: number): Token {
  const quote = source[start] ?? '"';
  let i = start + 1;
  while (i < source.length) {
    if (source[i] === "\\") {
      i += 2;
      continue;
    }
    if (source[i] === quote) {
      i += 1;
      break;
    }
    i += 1;
  }
  const raw = source.slice(start, i);
  const value = raw.length >= 2 && raw.endsWith(quote) ? raw.slice(1, -1) : raw.slice(1);
  return { kind: "string", start, end: i, raw, value };
}

function readCommentToken(source: string, start: number): Token {
  const isLine = source[start + 1] === "/";
  const idx = source.indexOf(isLine ? "\n" : "*/", start + 2);
  const end = idx === -1 ? source.length : isLine ? idx : idx + 2;
  const raw = source.slice(start, end);
  return { kind: "comment", start, end, raw, value: raw };
}

function readWordToken(source: string, start: number): Token {
  let j = start + 1;
  while (j < source.length && !/[\s[\]{},:"'`/]/.test(source[j] ?? "")) j += 1;
  const raw = source.slice(start, j);
  return { kind: "other", start, end: j, raw, value: raw };
}

function readTokenAt(source: string, i: number): Token {
  const ch = source[i] ?? "";
  if (ch === '"' || ch === "'" || ch === "`") return readStringToken(source, i);
  if (ch === "/" && (source[i + 1] === "/" || source[i + 1] === "*")) {
    return readCommentToken(source, i);
  }
  if ("[]{},:".includes(ch)) {
    return { kind: "punct", start: i, end: i + 1, raw: ch, value: ch };
  }
  return readWordToken(source, i);
}

export function scanTokens(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    if (/\s/.test(source[i] ?? "")) {
      i += 1;
      continue;
    }
    const tok = readTokenAt(source, i);
    tokens.push(tok);
    i = tok.end;
  }
  return tokens;
}

export function findMatchingClose(tokens: readonly Token[], openIndex: number): number {
  const open = tokens[openIndex]?.raw;
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  for (let i = openIndex; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok?.kind !== "punct") continue;
    if (tok.raw === open) depth += 1;
    if (tok.raw === close) depth -= 1;
    if (depth === 0) return i;
  }
  return -1;
}

export const nextSignificant = (tokens: readonly Token[], start: number, limit: number): number => {
  for (let i = start; i < limit; i += 1) if (tokens[i]?.kind !== "comment") return i;
  return -1;
};

export const prevSignificant = (tokens: readonly Token[], start: number, floor: number): number => {
  for (let i = start; i >= floor; i -= 1) if (tokens[i]?.kind !== "comment") return i;
  return -1;
};
