import { isRecord, parseJsonUnknown, readNumber, readRecord, readString } from "./json-guards.ts";
import { type JsrDocError, type JsrDocReport, toRepoRelative } from "./jsr-docs.ts";

interface ParsedDeclaration {
  readonly declarationKind?: string;
  readonly kind?: string;
  readonly filename?: string;
  readonly line: number;
  readonly doc?: string;
}

export interface AnalyzedDocJson {
  readonly errors: readonly JsrDocError[];
  readonly exportedTotal: number;
  readonly exportedDocumented: number;
  readonly topLevelFnClassTotal: number;
  readonly topLevelFnClassDocumented: number;
  readonly exportedSymbolNames: readonly string[];
}

export function computeCoveragePercent(documented: number, total: number): number {
  if (total <= 0) return 100;
  return Math.round((documented / total) * 1000) / 10;
}

function readNestedString(
  parent: Record<string, unknown>,
  childKey: string,
  fieldKey: string,
): string | undefined {
  const child = readRecord(parent, childKey);
  return child ? readString(child, fieldKey) : undefined;
}

function parseDeclaration(raw: unknown): ParsedDeclaration | null {
  if (!isRecord(raw)) return null;
  const location = readRecord(raw, "location");
  const declarationKind = readString(raw, "declarationKind");
  const kind = readString(raw, "kind");
  const filename = location ? readString(location, "filename") : undefined;
  const doc = readNestedString(raw, "jsDoc", "doc");
  return {
    ...(declarationKind !== undefined ? { declarationKind } : {}),
    ...(kind !== undefined ? { kind } : {}),
    ...(filename !== undefined ? { filename } : {}),
    line: (location ? readNumber(location, "line") : undefined) ?? 0,
    ...(doc !== undefined ? { doc } : {}),
  };
}

function extractExportedDeclarations(rawSym: unknown): {
  readonly name?: string;
  readonly decls: readonly ParsedDeclaration[];
} | null {
  if (!isRecord(rawSym)) return null;
  const rawDecls = rawSym["declarations"];
  if (!Array.isArray(rawDecls)) return null;
  const decls = rawDecls
    .map(parseDeclaration)
    .filter(
      (decl): decl is ParsedDeclaration =>
        decl !== null && decl.declarationKind === "export" && decl.kind !== "import",
    );
  if (decls.length === 0) return null;
  const name = readString(rawSym, "name");
  return name !== undefined ? { name, decls } : { decls };
}

function extractFirstNodeSymbols(parsed: unknown, packageName: string): readonly unknown[] {
  if (!isRecord(parsed)) {
    throw new Error(`Invalid deno doc --json output for ${packageName}: expected object`);
  }
  const nodes = readRecord(parsed, "nodes");
  const firstNode = nodes ? Object.values(nodes)[0] : undefined;
  const symbols = isRecord(firstNode) ? firstNode["symbols"] : undefined;
  return Array.isArray(symbols) ? symbols : [];
}

function buildMissingJsdocError(
  packageName: string,
  symbolName: string | undefined,
  decl: ParsedDeclaration,
  repoRoot: string,
): JsrDocError {
  const file = decl.filename ? toRepoRelative(decl.filename, repoRoot) : "<unknown>";
  const kind = decl.kind ?? "function";
  const name = symbolName ?? "<anonymous>";
  return {
    packageName,
    code: "missing-fn-class-jsdoc",
    file,
    line: decl.line,
    symbol: name,
    message: `exported ${kind} '${name}' is missing JSDoc documentation`,
  };
}

function isDocPresent(decls: readonly ParsedDeclaration[]): boolean {
  return decls.some((decl) => (decl.doc?.trim().length ?? 0) > 0);
}

export function analyzeDenoDocJson(
  rawJson: string,
  repoRoot: string,
  packageName: string,
): AnalyzedDocJson {
  const symbols = extractFirstNodeSymbols(parseJsonUnknown(rawJson), packageName);
  const errors: JsrDocError[] = [];
  const exportedSymbolNames: string[] = [];
  let exportedTotal = 0;
  let exportedDocumented = 0;
  let topLevelFnClassTotal = 0;
  let topLevelFnClassDocumented = 0;

  for (const rawSym of symbols) {
    const entry = extractExportedDeclarations(rawSym);
    if (entry === null) continue;
    if (entry.name) exportedSymbolNames.push(entry.name);

    exportedTotal += 1;
    const hasDoc = isDocPresent(entry.decls);
    if (hasDoc) exportedDocumented += 1;

    const fnClass = entry.decls.find((decl) => decl.kind === "function" || decl.kind === "class");
    if (fnClass === undefined) continue;
    topLevelFnClassTotal += 1;
    if (hasDoc) topLevelFnClassDocumented += 1;
    else errors.push(buildMissingJsdocError(packageName, entry.name, fnClass, repoRoot));
  }

  return {
    errors,
    exportedTotal,
    exportedDocumented,
    topLevelFnClassTotal,
    topLevelFnClassDocumented,
    exportedSymbolNames,
  };
}

const DENO_INSTALL_HINT =
  "Install Deno 2.x (e.g. `brew install deno` or https://docs.deno.com/runtime/getting_started/installation/) and re-run `pnpm check:docs`.";

export function buildMissingDenoReport(elapsedMs: number): JsrDocReport {
  return {
    ok: false,
    denoVersion: null,
    packages: [],
    errors: [
      {
        packageName: "workspace",
        code: "deno-exec-error",
        file: "",
        line: 0,
        symbol: "deno",
        message: `deno CLI not found in PATH. ${DENO_INSTALL_HINT}`,
      },
    ],
    warnings: [],
    topLevelFnClassTotal: 0,
    topLevelFnClassDocumented: 0,
    overallDocCoveragePercent: 0,
    elapsedMs,
  };
}

export function formatJsrDocReport(report: JsrDocReport): string {
  const status = report.ok ? "OK" : "FAIL";
  const lines = [
    `jsr-docs: ${status} (deno ${report.denoVersion ?? "missing"}, ${report.packages.length} packages, fn/class ${report.topLevelFnClassDocumented}/${report.topLevelFnClassTotal}, coverage ${report.overallDocCoveragePercent.toFixed(1)}%, ${report.elapsedMs}ms)`,
  ];
  for (const pkg of report.packages) {
    const mark = pkg.ok ? "PASS" : "FAIL";
    lines.push(
      `  [${mark}] ${pkg.name.padEnd(24)} fn/class=${pkg.topLevelFnClassDocumented}/${pkg.topLevelFnClassTotal}  docs=${pkg.docCoveragePercent.toFixed(1)}% (${pkg.exportedDocumented}/${pkg.exportedTotal})  errors=${pkg.errorCount}`,
    );
  }
  if (report.errors.length > 0) {
    lines.push("Errors:");
    for (const err of report.errors) {
      const loc = err.line > 0 ? `${err.file}:${err.line}` : err.file;
      lines.push(`  [${err.code}] (${err.packageName}) ${loc}: ${err.message}`);
    }
  }
  return `${lines.join("\n")}\n`;
}
