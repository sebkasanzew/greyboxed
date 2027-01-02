import { isRecord } from "./doctor-deps.ts";
import {
  buildDefaultConfig,
  inferConfigIdentity,
  rewriteUmbrellaImports,
  transformLegacyConfig,
} from "./upgrade-transforms.ts";
import type {
  CodemodDefinition,
  CodemodEvaluation,
  CodemodFinding,
  CodemodScanContext,
  RawFileEdit,
} from "./upgrade-types.ts";

const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"]);

function hasSourceExtension(relPath: string): boolean {
  const dot = relPath.lastIndexOf(".");
  return dot >= 0 && SOURCE_EXTENSIONS.has(relPath.slice(dot));
}

function readPhysicsRuntimeVersion(parsed: unknown): string | null {
  if (!isRecord(parsed)) return null;
  const header = parsed["header"];
  const candidate =
    isRecord(header) && isRecord(header["physicsRuntime"])
      ? header["physicsRuntime"]
      : isRecord(parsed["physicsRuntime"])
        ? parsed["physicsRuntime"]
        : null;
  if (!candidate) return null;
  const version = candidate["version"];
  return typeof version === "string" && version.trim().length > 0 ? version.trim() : null;
}

async function runUmbrellaImports(ctx: CodemodScanContext): Promise<CodemodEvaluation> {
  const candidates = ctx.files.filter(hasSourceExtension);
  const loaded = await Promise.all(
    candidates.map(async (relPath) => ({ relPath, before: await ctx.readFile(relPath) })),
  );
  const edits: RawFileEdit[] = [];
  for (const { relPath, before } of loaded) {
    const after = rewriteUmbrellaImports(before);
    if (after !== before) {
      edits.push({ path: relPath, kind: "modify", before, after });
    }
  }
  return { id: "template-to-umbrella-imports", edits, findings: [] };
}

async function runLegacyConfig(ctx: CodemodScanContext): Promise<CodemodEvaluation> {
  const configPath = "greyboxed.config.ts";
  if (ctx.files.includes(configPath)) {
    const before = await ctx.readFile(configPath);
    const after = transformLegacyConfig(before);
    if (after !== null && after !== before) {
      return {
        id: "legacy-config-to-define-config",
        edits: [{ path: configPath, kind: "modify", before, after }],
        findings: [],
      };
    }
    return { id: "legacy-config-to-define-config", edits: [], findings: [] };
  }

  let pkg: Record<string, unknown> | null = null;
  if (ctx.files.includes("package.json")) {
    try {
      const parsed: unknown = JSON.parse(await ctx.readFile("package.json"));
      pkg = isRecord(parsed) ? parsed : null;
    } catch {
      pkg = null;
    }
  }
  const identity = inferConfigIdentity(pkg, ctx.cwd);
  return {
    id: "legacy-config-to-define-config",
    edits: [{ path: configPath, kind: "create", before: "", after: buildDefaultConfig(identity) }],
    findings: [],
  };
}

async function runReplayAudit(ctx: CodemodScanContext): Promise<CodemodEvaluation> {
  const candidates = ctx.files.filter((relPath) => relPath.endsWith(".replay.json"));
  const loaded = await Promise.all(
    candidates.map(async (relPath) => ({ relPath, raw: await ctx.readFile(relPath) })),
  );
  const findings: CodemodFinding[] = [];
  for (const { relPath, raw } of loaded) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      findings.push({
        path: relPath,
        message: `Invalid JSON in replay file ${relPath}`,
        remediation: `Inspect or regenerate ${relPath} against physics runtime ${ctx.targetPhysicsRuntimeVersion}.`,
      });
      continue;
    }
    const version = readPhysicsRuntimeVersion(parsed);
    if (version === null) continue;
    if (version !== ctx.targetPhysicsRuntimeVersion) {
      findings.push({
        path: relPath,
        message: `physicsRuntime.version is ${version}, expected ${ctx.targetPhysicsRuntimeVersion}`,
        remediation: `Re-record or regenerate ${relPath} using @dimforge/rapier3d-deterministic-compat@${ctx.targetPhysicsRuntimeVersion}; golden replays are never mutated automatically.`,
      });
    }
  }
  return { id: "rapier-runtime-replay-audit", edits: [], findings };
}

export const UPGRADE_CODEMODS: readonly CodemodDefinition[] = [
  {
    id: "template-to-umbrella-imports",
    title: "Rewrite scoped package imports to @sebkas/greyboxed/* umbrella subpaths",
    description:
      "Migrates @greyboxed/contracts, @greyboxed/sim, @greyboxed/render-three, @greyboxed/runtime, @greyboxed/ui, @greyboxed/workbench, and @greyboxed/contracts/testing imports/re-exports/dynamic imports.",
    fromRange: "0.0.x",
    toVersion: "0.1.0",
    severity: "breaking",
    automated: true,
    run: runUmbrellaImports,
  },
  {
    id: "legacy-config-to-define-config",
    title: "Migrate greyboxed.config.ts to defineConfig(...)",
    description:
      "Creates greyboxed.config.ts inferred from package.json when missing, or wraps a raw export default object literal in defineConfig(...).",
    fromRange: "0.0.x",
    toVersion: "0.1.0",
    severity: "breaking",
    automated: true,
    run: runLegacyConfig,
  },
  {
    id: "rapier-runtime-replay-audit",
    title: "Audit golden replay physicsRuntime.version alignment",
    description:
      "Scans *.replay.json files for physicsRuntime.version mismatches against the target Rapier runtime without mutating replay files.",
    fromRange: "0.1.x",
    toVersion: "0.2.0",
    severity: "advisory",
    automated: false,
    run: runReplayAudit,
  },
];

export function findCodemodById(id: string): CodemodDefinition | undefined {
  return UPGRADE_CODEMODS.find((entry) => entry.id === id);
}
