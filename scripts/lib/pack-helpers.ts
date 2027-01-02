import { execFile } from "node:child_process";
import { chmod, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { PublishPackageVersions } from "./framework-pack-manifest.ts";
import { isRecord } from "./json-guards.ts";

const execFileAsync = promisify(execFile);

export interface PackReport {
  readonly tarballPath: string;
  readonly tarballBytes: number;
  readonly unpackedBytes: number;
  readonly fileCount: number;
  readonly rewrittenDtsFiles: number;
}

export async function runPackCommand(
  command: string,
  args: readonly string[],
  cwd: string,
): Promise<string> {
  const { stdout } = await execFileAsync(command, [...args], {
    cwd,
    maxBuffer: 32 * 1024 * 1024,
  });
  return stdout;
}

async function readJsonRecord(filePath: string): Promise<Record<string, unknown>> {
  const parsed: unknown = JSON.parse(await readFile(filePath, "utf8"));
  if (!isRecord(parsed)) {
    throw new Error(`Expected JSON object in ${filePath}`);
  }
  return parsed;
}

function readDepVersion(pkg: Record<string, unknown>, section: string, name: string): string {
  const rawSection = pkg[section];
  const value = isRecord(rawSection) ? rawSection[name] : undefined;
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`Missing "${name}" in "${section}"`);
  }
  return value;
}

function readPeerMap(pkg: Record<string, unknown>): Record<string, string> {
  const peers = pkg["peerDependencies"];
  if (!isRecord(peers)) return {};
  return Object.fromEntries(
    Object.entries(peers).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].length > 0,
    ),
  );
}

export async function resolveFrameworkVersions(repoRoot: string): Promise<PublishPackageVersions> {
  const [frameworkPkg, contractsPkg, simPkg, renderPkg, cliPkg, guardrailsPkg] = await Promise.all([
    readJsonRecord(path.join(repoRoot, "packages/greyboxed/package.json")),
    readJsonRecord(path.join(repoRoot, "packages/contracts/package.json")),
    readJsonRecord(path.join(repoRoot, "packages/sim/package.json")),
    readJsonRecord(path.join(repoRoot, "packages/render-three/package.json")),
    readJsonRecord(path.join(repoRoot, "packages/cli/package.json")),
    readJsonRecord(path.join(repoRoot, "packages/guardrails/package.json")),
  ]);
  const version = frameworkPkg["version"];
  if (typeof version !== "string") {
    throw new Error("Missing version in packages/greyboxed/package.json");
  }
  return {
    version,
    zod: readDepVersion(contractsPkg, "dependencies", "zod"),
    rapier: readDepVersion(simPkg, "dependencies", "@dimforge/rapier3d-deterministic-compat"),
    statsGl: readDepVersion(renderPkg, "dependencies", "stats-gl"),
    three: readDepVersion(renderPkg, "dependencies", "three"),
    typesThree: readDepVersion(renderPkg, "devDependencies", "@types/three"),
    viteRange: ">=6.0.0",
    ink: readDepVersion(cliPkg, "dependencies", "ink"),
    react: readDepVersion(cliPkg, "dependencies", "react"),
    guardrailPeers: readPeerMap(guardrailsPkg),
  };
}

export async function measureDirectory(dir: string): Promise<{ bytes: number; files: number }> {
  const entries = await readdir(dir, { withFileTypes: true });
  const results = await Promise.all(
    entries.map(async (entry) => {
      const fullPath = path.join(dir, entry.name);
      return entry.isDirectory()
        ? measureDirectory(fullPath)
        : { bytes: (await stat(fullPath)).size, files: 1 };
    }),
  );
  return results.reduce(
    (acc, item) => ({ bytes: acc.bytes + item.bytes, files: acc.files + item.files }),
    { bytes: 0, files: 0 },
  );
}

export async function stagePackageManifest(
  stageDir: string,
  manifest: Record<string, unknown>,
): Promise<void> {
  const text = `${JSON.stringify(manifest, null, 2)}\n`;
  if (text.includes("workspace:")) {
    throw new Error("Packed package.json must not contain workspace: references.");
  }
  await writeFile(path.join(stageDir, "package.json"), text, "utf8");
}

export async function ensureExecutableShebang(filePath: string): Promise<void> {
  const source = await readFile(filePath, "utf8");
  if (!source.startsWith("#!/usr/bin/env node\n")) {
    await writeFile(filePath, `#!/usr/bin/env node\n${source}`, "utf8");
  }
  await chmod(filePath, 0o755);
}
