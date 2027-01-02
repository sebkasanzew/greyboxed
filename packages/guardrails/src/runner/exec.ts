import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { resolvePackagedPresetPaths } from "../paths.js";

export interface ExecResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly durationMs: number;
}

export function resolveToolBinary(toolName: string, cwd: string, explicitBinDir?: string): string {
  const candidates: string[] = [];
  if (explicitBinDir !== undefined) {
    candidates.push(path.join(explicitBinDir, toolName));
  }
  candidates.push(path.join(cwd, "node_modules", ".bin", toolName));
  const { packageRoot } = resolvePackagedPresetPaths();
  candidates.push(path.join(packageRoot, "node_modules", ".bin", toolName));
  candidates.push(path.resolve(packageRoot, "..", "..", "node_modules", ".bin", toolName));

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return toolName;
}

export function execTool(
  command: string,
  args: readonly string[],
  cwd: string,
): Promise<ExecResult> {
  const startedAt = performance.now();
  return new Promise((resolve) => {
    const child = spawn(command, [...args], {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, NO_COLOR: "1" },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error: Error) => {
      resolve({
        exitCode: 127,
        stdout,
        stderr: stderr + error.message,
        durationMs: Math.round(performance.now() - startedAt),
      });
    });
    child.on("close", (code) => {
      resolve({
        exitCode: code ?? 1,
        stdout,
        stderr,
        durationMs: Math.round(performance.now() - startedAt),
      });
    });
  });
}
