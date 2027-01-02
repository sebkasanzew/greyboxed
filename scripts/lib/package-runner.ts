import { execFile } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { isRecord, parseJsonUnknown } from "./json-guards.ts";
import type { PublishablePackage } from "./packages.ts";

const execFileAsync = promisify(execFile);

interface ExecResult {
  readonly stdout: string;
  readonly stderr: string;
  readonly code: number;
}

interface PackedTarballInfo {
  readonly pkg: PublishablePackage;
  readonly tarballPath: string;
  readonly tarballBytes: number;
  readonly unpackedBytes: number;
  readonly manifest: Record<string, unknown>;
}

function readExecField(error: object, key: "stdout" | "stderr"): string {
  if (!(key in error)) return "";
  const value: unknown = Reflect.get(error, key);
  return typeof value === "string" ? value : "";
}

function readExecCode(error: object): number {
  const rawCode: unknown = Reflect.get(error, "code");
  return typeof rawCode === "number" ? rawCode : 1;
}

function toExecErrorResult(error: unknown): ExecResult {
  if (typeof error !== "object" || error === null) {
    throw error;
  }
  return {
    stdout: readExecField(error, "stdout"),
    stderr: readExecField(error, "stderr"),
    code: readExecCode(error),
  };
}

export async function runExec(
  command: string,
  args: readonly string[],
  options: { readonly cwd?: string; readonly env?: NodeJS.ProcessEnv } = {},
): Promise<ExecResult> {
  try {
    const result = await execFileAsync(command, [...args], {
      cwd: options.cwd,
      env: options.env ?? process.env,
      maxBuffer: 20 * 1024 * 1024,
    });
    return { stdout: result.stdout, stderr: result.stderr, code: 0 };
  } catch (error: unknown) {
    return toExecErrorResult(error);
  }
}

function tarballFilenameFor(pkg: PublishablePackage): string {
  const slug = pkg.name.replace(/^@/, "").replaceAll("/", "-");
  return `${slug}-${pkg.version}.tgz`;
}

function findPackedTarballPath(
  pkg: PublishablePackage,
  destinationDir: string,
  beforeFiles: ReadonlySet<string>,
): string {
  const expectedName = tarballFilenameFor(pkg);
  const currentFiles = readdirSync(destinationDir);
  if (currentFiles.includes(expectedName)) {
    return path.join(destinationDir, expectedName);
  }
  const match = currentFiles.find((name) => name.endsWith(".tgz") && !beforeFiles.has(name));
  if (!match) {
    throw new Error(`Could not find packed tarball for ${pkg.name} in ${destinationDir}`);
  }
  return path.join(destinationDir, match);
}

function parseTarEntrySize(line: string): number {
  const sizeToken = line.trim().split(/\s+/)[4];
  return sizeToken && /^\d+$/.test(sizeToken) ? Number(sizeToken) : 0;
}

async function computeUnpackedBytes(tarballPath: string): Promise<number> {
  const listResult = await runExec("tar", ["-tzvf", tarballPath]);
  if (listResult.code !== 0) {
    throw new Error(`Failed listing tarball contents for ${tarballPath}: ${listResult.stderr}`);
  }
  return listResult.stdout
    .split(/\r?\n/)
    .reduce((total, line) => total + parseTarEntrySize(line), 0);
}

export async function packPackageTarball(
  repoRoot: string,
  pkg: PublishablePackage,
  destinationDir: string,
): Promise<PackedTarballInfo> {
  const beforeFiles = new Set(readdirSync(destinationDir));
  const packResult = await runExec(
    "pnpm",
    ["--filter", pkg.name, "pack", "--pack-destination", destinationDir],
    { cwd: repoRoot },
  );
  if (packResult.code !== 0) {
    throw new Error(
      `pnpm pack failed for ${pkg.name}:\n${packResult.stdout}\n${packResult.stderr}`,
    );
  }

  const tarballPath = findPackedTarballPath(pkg, destinationDir, beforeFiles);
  const manifestResult = await runExec("tar", ["-xOf", tarballPath, "package/package.json"]);
  if (manifestResult.code !== 0) {
    throw new Error(
      `Failed reading package/package.json from ${tarballPath}: ${manifestResult.stderr}`,
    );
  }
  const parsed = parseJsonUnknown(manifestResult.stdout);
  if (!isRecord(parsed)) {
    throw new Error(`Invalid package/package.json in ${tarballPath}`);
  }

  return {
    pkg,
    tarballPath,
    tarballBytes: statSync(tarballPath).size,
    unpackedBytes: await computeUnpackedBytes(tarballPath),
    manifest: parsed,
  };
}

export function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(2)} KB`;
}
