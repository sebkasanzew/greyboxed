export type GuardrailTier = "fast" | "full" | "deep";
export type DiagnosticSeverity = "error" | "warn" | "info";
export type CheckStatus = "pass" | "fail" | "skip";

export interface GuardrailDiagnostic {
  readonly tool: string;
  readonly rule: string;
  readonly file: string;
  readonly line: number;
  readonly severity: DiagnosticSeverity;
  readonly message: string;
}

export interface CheckReport {
  readonly name: string;
  readonly status: CheckStatus;
  readonly exitCode: number;
  readonly durationMs: number;
  readonly diagnosticCount: number;
  readonly summary: string;
  readonly diagnostics: readonly GuardrailDiagnostic[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function toPositiveLine(value: unknown, zeroIndexed: boolean): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 1;
  const line = zeroIndexed ? value + 1 : value;
  return line >= 1 ? Math.floor(line) : 1;
}

function toSeverity(value: unknown): DiagnosticSeverity {
  if (value === "warning" || value === "warn" || value === "moderate") return "warn";
  if (value === "info" || value === "hint") return "info";
  return "error";
}

function safeParseJson(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return undefined;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return undefined;
  }
}

export function parseTscDiagnostics(output: string): GuardrailDiagnostic[] {
  const results: GuardrailDiagnostic[] = [];
  const pattern = /^(.+?)\((\d+),\d+\):\s+(error|warning)\s+(TS\d+):\s+(.+)$/;
  for (const line of output.split(/\r?\n/)) {
    const match = pattern.exec(line);
    if (!match) continue;
    const [, file, rawLine, rawSeverity, rule, message] = match;
    results.push({
      tool: "typecheck",
      rule: rule ?? "TS0000",
      file: file ?? "",
      line: Number.parseInt(rawLine ?? "1", 10),
      severity: rawSeverity === "warning" ? "warn" : "error",
      message: message ?? "",
    });
  }
  return results;
}

function parseDiagnosticsField(
  stdout: string,
  mapItem: (item: Record<string, unknown>) => GuardrailDiagnostic,
): GuardrailDiagnostic[] {
  const parsed = safeParseJson(stdout);
  if (!isRecord(parsed) || !Array.isArray(parsed["diagnostics"])) return [];
  const results: GuardrailDiagnostic[] = [];
  for (const item of parsed["diagnostics"]) {
    if (!isRecord(item)) continue;
    results.push(mapItem(item));
  }
  return results;
}

export function parseOxlintDiagnostics(stdout: string): GuardrailDiagnostic[] {
  return parseDiagnosticsField(stdout, (item) => {
    const labels = item["labels"];
    const firstLabel = Array.isArray(labels) && isRecord(labels[0]) ? labels[0] : undefined;
    const span = firstLabel && isRecord(firstLabel["span"]) ? firstLabel["span"] : undefined;
    return {
      tool: "lint",
      rule: toString(item["code"], "oxlint"),
      file: toString(item["filename"]),
      line: toPositiveLine(span?.["line"], false),
      severity: toSeverity(item["severity"]),
      message: toString(item["message"]),
    };
  });
}

export function parseBiomeDiagnostics(stdout: string): GuardrailDiagnostic[] {
  return parseDiagnosticsField(stdout, (item) => {
    const location = isRecord(item["location"]) ? item["location"] : undefined;
    const start = location && isRecord(location["start"]) ? location["start"] : undefined;
    return {
      tool: "format",
      rule: toString(item["category"], "format"),
      file: toString(location?.["path"]),
      line: toPositiveLine(start?.["line"], true),
      severity: toSeverity(item["severity"]),
      message: toString(item["message"]),
    };
  });
}

export function parseAstGrepDiagnostics(stdout: string): GuardrailDiagnostic[] {
  const parsed = safeParseJson(stdout);
  if (!Array.isArray(parsed)) return [];
  const results: GuardrailDiagnostic[] = [];
  for (const item of parsed) {
    if (!isRecord(item)) continue;
    const range = isRecord(item["range"]) ? item["range"] : undefined;
    const start = range && isRecord(range["start"]) ? range["start"] : undefined;
    results.push({
      tool: "ast-grep",
      rule: toString(item["ruleId"], "ast-grep"),
      file: toString(item["file"]),
      line: toPositiveLine(start?.["line"], true),
      severity: toSeverity(item["severity"]),
      message: toString(item["message"]),
    });
  }
  return results;
}

function recordField(
  obj: Record<string, unknown>,
  key: string,
): Record<string, unknown> | undefined {
  const value = obj[key];
  return isRecord(value) ? value : undefined;
}

function firstActionDescription(item: Record<string, unknown>): unknown {
  const actions = item["actions"];
  if (!Array.isArray(actions)) return undefined;
  const first: unknown = actions[0];
  return isRecord(first) ? first["description"] : undefined;
}

function mapFallowFinding(
  item: Record<string, unknown>,
  fallbackRule: string,
): GuardrailDiagnostic {
  const location = recordField(item, "location");
  const details = recordField(item, "details");
  const rule = toString(item["rule"], fallbackRule);
  return {
    tool: "fallow",
    rule,
    file: toString(location?.["path"] ?? details?.["path"] ?? item["path"]),
    line: toPositiveLine(location?.["line"] ?? details?.["line"], false),
    severity: toSeverity(item["severity"]),
    message: toString(firstActionDescription(item) ?? item["message"], rule),
  };
}

function collectFallowSection(
  section: unknown,
  fallbackRule: string,
  target: GuardrailDiagnostic[],
): void {
  if (!isRecord(section) || !Array.isArray(section["findings"])) return;
  for (const item of section["findings"]) {
    if (isRecord(item)) target.push(mapFallowFinding(item, fallbackRule));
  }
}

export function parseFallowDiagnostics(stdout: string): GuardrailDiagnostic[] {
  const parsed = safeParseJson(stdout);
  if (!isRecord(parsed)) return [];
  const results: GuardrailDiagnostic[] = [];
  if (parsed["error"] === true) {
    results.push({
      tool: "fallow",
      rule: toString(parsed["code"], "FALLOW_ERROR"),
      file: "",
      line: 1,
      severity: "error",
      message: toString(parsed["message"], "fallow failed"),
    });
    return results;
  }
  collectFallowSection(parsed["dead_code"], "dead-code", results);
  collectFallowSection(parsed["duplication"], "duplication", results);
  collectFallowSection(parsed["health"], "health", results);
  collectFallowSection(parsed["architecture"], "architecture", results);
  return results;
}
