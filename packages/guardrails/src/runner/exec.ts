import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { resolvePackagedPresetPaths } from "../paths.js";

const MAX_TOOL_OUTPUT_BYTES = 32 * 1024 * 1024;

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
    execFile(
      command,
      [...args],
      {
        cwd,
        env: { ...process.env, NO_COLOR: "1" },
        maxBuffer: MAX_TOOL_OUTPUT_BYTES,
      },
      (error, stdout, stderr) => {
        const durationMs = Math.round(performance.now() - startedAt);
        if (error === null) {
          resolve({ exitCode: 0, stdout, stderr, durationMs });
          return;
        }
        const rawCode = Reflect.get(error, "code");
        const exitCode = typeof rawCode === "number" ? rawCode : rawCode === "ENOENT" ? 127 : 1;
        resolve({
          exitCode,
          stdout,
          stderr: stderr.length > 0 ? stderr : error.message,
          durationMs,
        });
      },
    );
  });
}
