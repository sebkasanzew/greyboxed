import path from "node:path";
import { stripVTControlCharacters } from "node:util";

export interface JsrPublicPackage {
  readonly name: string;
  readonly entrypoint: string;
  readonly srcPrefix: string;
}

const pkg = (name: string, dir: string): JsrPublicPackage => ({
  name,
  entrypoint: `packages/${dir}/src/index.ts`,
  srcPrefix: `packages/${dir}/`,
});

export const JSR_PUBLIC_PACKAGES: readonly JsrPublicPackage[] = [
  pkg("@greyboxed/contracts", "contracts"),
  pkg("@greyboxed/sim", "sim"),
  pkg("@greyboxed/render-three", "render-three"),
  pkg("@greyboxed/ui", "ui"),
  pkg("@greyboxed/runtime", "runtime"),
  pkg("@greyboxed/workbench", "workbench"),
  pkg("@greyboxed/guardrails", "guardrails"),
  pkg("greyboxed", "greyboxed"),
];

export interface JsrDocError {
  readonly packageName: string;
  readonly code: string;
  readonly file: string;
  readonly line: number;
  readonly symbol: string;
  readonly message: string;
}

export interface PackageJsrDocReport {
  readonly name: string;
  readonly entrypoint: string;
  readonly ok: boolean;
  readonly errorCount: number;
  readonly warningCount: number;
  readonly exportedTotal: number;
  readonly exportedDocumented: number;
  readonly docCoveragePercent: number;
  readonly topLevelFnClassTotal: number;
  readonly topLevelFnClassDocumented: number;
  readonly allowlistedBrandCount: number;
  readonly allowlistedSchemaCount: number;
  readonly lintMissingJsdocCount: number;
}

export interface JsrDocReport {
  readonly ok: boolean;
  readonly denoVersion: string | null;
  readonly packages: readonly PackageJsrDocReport[];
  readonly errors: readonly JsrDocError[];
  readonly warnings: readonly string[];
  readonly topLevelFnClassTotal: number;
  readonly topLevelFnClassDocumented: number;
  readonly overallDocCoveragePercent: number;
  readonly elapsedMs: number;
}

interface ParseDenoDocLintOptions {
  readonly packageSrcPrefix?: string;
  readonly siblingExportedSymbols?: ReadonlySet<string>;
}

const ALLOWED_UNIT_BRAND_FILE = "packages/contracts/src/units.ts";
const ALLOWED_UNIT_BRANDS = new Set<string>([
  "metersBrand",
  "secondsBrand",
  "radiansBrand",
  "metersPerSecondBrand",
  "tickBrand",
  "entityIdBrand",
  "seedBrand",
]);

const LOCATION_PATTERN = /^\s*-->\s*(.+?):(\d+):(\d+)\s*$/m;
const SNIPPET_PATTERN = /^\s*\d+\s*\|\s*(.+)$/m;
const PRIVATE_REF_PATTERN = /references private type '([^']+)'/;
const EXPORT_SYMBOL_PATTERN =
  /export\s+(?:declare\s+)?(?:const|let|var|function\*?|async\s+function\*?|class|abstract\s+class)\s+([A-Za-z0-9_$]+)/;

export function stripAnsi(text: string): string {
  return stripVTControlCharacters(text);
}

export function toRepoRelative(rawPath: string, repoRoot: string): string {
  const withoutScheme = rawPath.startsWith("file://") ? rawPath.slice("file://".length) : rawPath;
  const normalizedRoot = path.resolve(repoRoot);
  if (path.isAbsolute(withoutScheme)) {
    return path.relative(normalizedRoot, path.resolve(withoutScheme)).split(path.sep).join("/");
  }
  return withoutScheme.split(path.sep).join("/");
}

export function buildWorkspaceImportMap(repoRoot: string): {
  readonly imports: Readonly<Record<string, string>>;
} {
  const root = path.resolve(repoRoot);
  const toUrl = (relPath: string): string => `file://${path.join(root, relPath)}`;
  return {
    imports: {
      "@greyboxed/contracts": toUrl("packages/contracts/src/index.ts"),
      "@greyboxed/contracts/testing": toUrl("packages/contracts/testing/index.ts"),
      "@greyboxed/sim": toUrl("packages/sim/src/index.ts"),
      "@greyboxed/render-three": toUrl("packages/render-three/src/index.ts"),
      "@greyboxed/ui": toUrl("packages/ui/src/index.ts"),
      "@greyboxed/runtime": toUrl("packages/runtime/src/index.ts"),
      "@greyboxed/workbench": toUrl("packages/workbench/src/index.ts"),
      "@greyboxed/guardrails": toUrl("packages/guardrails/src/index.ts"),
      "@greyboxed/cli": toUrl("packages/cli/src/index.ts"),
    },
  };
}

export function isAllowlistedPrivateTypeRef(file: string, referencedType: string): boolean {
  const normalized = file.split(path.sep).join("/");
  return (
    normalized === ALLOWED_UNIT_BRAND_FILE &&
    referencedType.endsWith("Brand") &&
    ALLOWED_UNIT_BRANDS.has(referencedType)
  );
}

export function isAllowlistedMissingExplicitType(symbolName: string): boolean {
  return symbolName.length > "Schema".length && symbolName.endsWith("Schema");
}

interface ParsedLintResult {
  readonly errors: readonly JsrDocError[];
  readonly warnings: readonly string[];
  readonly lintMissingJsdocCount: number;
  readonly allowlistedBrandCount: number;
  readonly allowlistedSchemaCount: number;
}

function parseSnippetSymbol(block: string): string {
  const snippet = block.match(SNIPPET_PATTERN)?.[1]?.trim() ?? "";
  return snippet.match(EXPORT_SYMBOL_PATTERN)?.[1] ?? "";
}

function parseLintLocation(
  block: string,
  repoRoot: string,
): { readonly file: string; readonly line: number; readonly symbol: string } {
  const loc = block.match(LOCATION_PATTERN);
  const rawFile = loc?.[1];
  const rawLine = loc?.[2];
  return {
    file: rawFile ? toRepoRelative(rawFile, repoRoot) : "<unknown>",
    line: rawLine ? Number.parseInt(rawLine, 10) : 0,
    symbol: parseSnippetSymbol(block),
  };
}

function shouldSkipCrossPackageRef(
  file: string,
  refType: string,
  options: ParseDenoDocLintOptions,
): boolean {
  const prefix = options.packageSrcPrefix;
  if (prefix && !file.startsWith(prefix)) return true;
  return refType.length > 0 && (options.siblingExportedSymbols?.has(refType) ?? false);
}

type ClassifiedLint = {
  readonly error?: JsrDocError;
  readonly kind: "jsdoc" | "brand" | "schema" | "cross-package" | "error";
};

function classifyPrivateTypeRef(
  message: string,
  loc: { readonly file: string; readonly line: number; readonly symbol: string },
  packageName: string,
  options: ParseDenoDocLintOptions,
): ClassifiedLint {
  const refType = message.match(PRIVATE_REF_PATTERN)?.[1] ?? "";
  if (isAllowlistedPrivateTypeRef(loc.file, refType)) return { kind: "brand" };
  if (shouldSkipCrossPackageRef(loc.file, refType, options)) return { kind: "cross-package" };
  const symbol = refType || loc.symbol;
  return {
    kind: "error",
    error: { packageName, code: "private-type-ref", ...loc, symbol, message },
  };
}

function classifyLintBlock(
  code: string,
  message: string,
  block: string,
  repoRoot: string,
  packageName: string,
  options: ParseDenoDocLintOptions,
): ClassifiedLint {
  if (code === "missing-jsdoc") return { kind: "jsdoc" };
  const loc = parseLintLocation(block, repoRoot);
  if (code === "private-type-ref") {
    return classifyPrivateTypeRef(message, loc, packageName, options);
  }
  if (code === "missing-explicit-type" && isAllowlistedMissingExplicitType(loc.symbol)) {
    return { kind: "schema" };
  }
  return { kind: "error", error: { packageName, code, ...loc, message } };
}

export function parseDenoDocLintOutput(
  rawOutput: string,
  repoRoot: string,
  packageName: string,
  options: ParseDenoDocLintOptions = {},
): ParsedLintResult {
  const clean = stripAnsi(rawOutput);
  const warnings = clean
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("Warning "));

  const errors: JsrDocError[] = [];
  const counts = { jsdoc: 0, brand: 0, schema: 0, "cross-package": 0 };

  for (const block of clean.split(/(?=^error\[)/m)) {
    const header = block.match(/^error\[([^\]]+)\]:\s*(.+)/);
    if (header === null) continue;
    const code = header[1] ?? "unknown";
    const msg = (header[2] ?? "").trim();
    const res = classifyLintBlock(code, msg, block, repoRoot, packageName, options);
    if (res.kind === "error") {
      if (res.error !== undefined) errors.push(res.error);
    } else {
      counts[res.kind] += 1;
    }
  }

  return {
    errors,
    warnings,
    lintMissingJsdocCount: counts.jsdoc,
    allowlistedBrandCount: counts.brand,
    allowlistedSchemaCount: counts.schema,
  };
}
