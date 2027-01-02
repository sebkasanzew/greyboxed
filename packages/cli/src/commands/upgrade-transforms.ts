import path from "node:path";

const UMBRELLA_IMPORT_MAP: ReadonlyMap<string, string> = new Map([
  ["@greyboxed/contracts", "@sebkas/greyboxed/contracts"],
  ["@greyboxed/sim", "@sebkas/greyboxed/sim"],
  ["@greyboxed/render-three", "@sebkas/greyboxed/render-three"],
  ["@greyboxed/runtime", "@sebkas/greyboxed/runtime"],
  ["@greyboxed/ui", "@sebkas/greyboxed/ui"],
  ["@greyboxed/workbench", "@sebkas/greyboxed/workbench"],
  ["@greyboxed/contracts/testing", "@sebkas/greyboxed/testing"],
]);

interface Token {
  readonly kind: "ident" | "string" | "punct" | "template";
  readonly value: string;
  readonly start: number;
  readonly end: number;
}

const isIdentStart = (ch: string): boolean => /[A-Za-z_$]/.test(ch);
const isIdentPart = (ch: string): boolean => /[A-Za-z0-9_$]/.test(ch);

function skipComment(source: string, i: number): number | null {
  const ch = source[i];
  const next = source[i + 1];
  if (ch !== "/") return null;
  if (next === "/") {
    const nl = source.indexOf("\n", i + 2);
    return nl === -1 ? source.length : nl;
  }
  if (next === "*") {
    const end = source.indexOf("*/", i + 2);
    return end === -1 ? source.length : end + 2;
  }
  return null;
}

function readQuoted(source: string, index: number, quote: string): number {
  let i = index + 1;
  while (i < source.length) {
    if (source[i] === "\\") {
      i += 2;
      continue;
    }
    if (source[i] === quote) return i + 1;
    i += 1;
  }
  return source.length;
}

function readStringToken(
  source: string,
  i: number,
  quote: string,
): { readonly token: Token; readonly next: number } {
  const end = readQuoted(source, i, quote);
  const kind = quote === "`" ? "template" : "string";
  return { token: { kind, value: source.slice(i + 1, end - 1), start: i, end }, next: end };
}

function readIdentToken(
  source: string,
  i: number,
): { readonly token: Token; readonly next: number } {
  let end = i + 1;
  while (end < source.length && isIdentPart(source[end] ?? "")) end += 1;
  return { token: { kind: "ident", value: source.slice(i, end), start: i, end }, next: end };
}

function readTokenAt(source: string, i: number): { readonly token: Token; readonly next: number } {
  const ch = source[i] ?? "";
  if (ch === "'" || ch === '"' || ch === "`") return readStringToken(source, i, ch);
  if (isIdentStart(ch)) return readIdentToken(source, i);
  return { token: { kind: "punct", value: ch, start: i, end: i + 1 }, next: i + 1 };
}

function tokenizeCode(source: string): readonly Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    if (/\s/.test(source[i] ?? "")) {
      i += 1;
      continue;
    }
    const afterComment = skipComment(source, i);
    if (afterComment !== null) {
      i = afterComment;
      continue;
    }
    const { token, next } = readTokenAt(source, i);
    tokens.push(token);
    i = next;
  }
  return tokens;
}

const isNotMember = (tok: Token | undefined): boolean => !tok || tok.value !== ".";

function isAfterFromClause(prev: Token | undefined, before: Token | undefined): boolean {
  if (prev?.kind !== "ident" || prev.value !== "from" || !before) return false;
  return (
    before.value === "}" ||
    before.value === "*" ||
    before.kind === "ident" ||
    before.kind === "string"
  );
}

const isDynamicImportArg = (
  prev: Token | undefined,
  before: Token | undefined,
  before2: Token | undefined,
): boolean => prev?.value === "(" && before?.value === "import" && isNotMember(before2);

function isModuleSpecifierPosition(tokens: readonly Token[], index: number): boolean {
  const prev = tokens[index - 1];
  const before = tokens[index - 2];
  const before2 = tokens[index - 3];
  if (isAfterFromClause(prev, before)) return isNotMember(before2);
  if (prev?.kind === "ident" && prev.value === "import") return isNotMember(before);
  return isDynamicImportArg(prev, before, before2);
}

function applyReplacements(
  source: string,
  replacements: readonly { readonly start: number; readonly end: number; readonly text: string }[],
): string {
  let result = source;
  for (let i = replacements.length - 1; i >= 0; i -= 1) {
    const rep = replacements[i];
    if (rep) result = `${result.slice(0, rep.start)}${rep.text}${result.slice(rep.end)}`;
  }
  return result;
}

export function rewriteUmbrellaImports(source: string): string {
  if (!source.includes("@greyboxed/")) return source;
  const tokens = tokenizeCode(source);
  const replacements: { start: number; end: number; text: string }[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok?.kind !== "string") continue;
    const target = UMBRELLA_IMPORT_MAP.get(tok.value);
    if (!target || !isModuleSpecifierPosition(tokens, i)) continue;
    const quote = source[tok.start] ?? '"';
    replacements.push({ start: tok.start, end: tok.end, text: `${quote}${target}${quote}` });
  }
  return applyReplacements(source, replacements);
}

export interface ConfigIdentity {
  readonly id: string;
  readonly appName: string;
}

function toSlug(raw: string): string {
  const withoutScope = raw.startsWith("@") ? (raw.split("/")[1] ?? raw) : raw;
  return (
    withoutScope
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "greyboxed-app"
  );
}

export function inferConfigIdentity(
  pkg: Record<string, unknown> | null,
  cwd: string,
): ConfigIdentity {
  const pkgName = typeof pkg?.["name"] === "string" ? pkg["name"].trim() : "";
  const appName = pkgName.length > 0 ? pkgName : path.basename(cwd) || "greyboxed-app";
  return { id: toSlug(appName), appName };
}

export function buildDefaultConfig(identity: ConfigIdentity): string {
  return [
    `import { defineConfig } from "@sebkas/greyboxed";`,
    ``,
    `export default defineConfig({`,
    `  id: ${JSON.stringify(identity.id)},`,
    `  appName: ${JSON.stringify(identity.appName)},`,
    `});`,
    ``,
  ].join("\n");
}

function findMatchingBraceEnd(tokens: readonly Token[], openIndex: number): number | null {
  let depth = 0;
  for (let i = openIndex; i < tokens.length; i += 1) {
    const val = tokens[i]?.value;
    if (val === "{") depth += 1;
    else if (val === "}") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return null;
}

function findExportDefaultObject(
  tokens: readonly Token[],
): { readonly startTok: Token; readonly endTok: Token } | null {
  const idx = tokens.findIndex(
    (tok, i) =>
      tok.kind === "ident" &&
      tok.value === "export" &&
      tokens[i + 1]?.kind === "ident" &&
      tokens[i + 1]?.value === "default",
  );
  const target = idx >= 0 ? tokens[idx + 2] : undefined;
  if (target?.kind !== "punct" || target.value !== "{") return null;
  const closeIdx = findMatchingBraceEnd(tokens, idx + 2);
  const endTok = closeIdx === null ? undefined : tokens[closeIdx];
  return endTok ? { startTok: target, endTok } : null;
}

export function transformLegacyConfig(source: string): string | null {
  const tokens = tokenizeCode(source);
  const range = findExportDefaultObject(tokens);
  if (!range) return null;
  const { startTok, endTok } = range;
  const wrapped = `${source.slice(0, startTok.start)}defineConfig(${source.slice(startTok.start, endTok.end)})${source.slice(endTok.end)}`;
  const hasImport = tokens.some((tok) => tok.kind === "ident" && tok.value === "defineConfig");
  return hasImport ? wrapped : `import { defineConfig } from "@sebkas/greyboxed";\n\n${wrapped}`;
}
