import { existsSync } from "node:fs";
import path from "node:path";

export type PackageManager = "pnpm" | "npm" | "bun";

export const PACKAGE_MANAGERS: readonly PackageManager[] = ["pnpm", "npm", "bun"];

export function isPackageManager(value: string): value is PackageManager {
  return PACKAGE_MANAGERS.some((pm) => pm === value);
}

function detectPackageManagerFromUserAgent(userAgent: string | undefined): PackageManager | null {
  if (!userAgent) return null;
  const token = userAgent.trim().toLowerCase();
  if (token.startsWith("bun/")) return "bun";
  if (token.startsWith("pnpm/")) return "pnpm";
  if (token.startsWith("npm/")) return "npm";
  return null;
}

function detectPackageManagerFromLockfile(cwd: string): PackageManager | null {
  if (existsSync(path.join(cwd, "bun.lock")) || existsSync(path.join(cwd, "bun.lockb"))) {
    return "bun";
  }
  if (existsSync(path.join(cwd, "pnpm-lock.yaml"))) return "pnpm";
  if (existsSync(path.join(cwd, "package-lock.json"))) return "npm";
  return null;
}

export function detectPackageManager(
  env: Readonly<Record<string, string | undefined>>,
  cwd?: string,
  override?: PackageManager,
): PackageManager {
  if (override) return override;
  const fromUa = detectPackageManagerFromUserAgent(env["npm_config_user_agent"]);
  if (fromUa) return fromUa;
  if (cwd) {
    const fromLock = detectPackageManagerFromLockfile(cwd);
    if (fromLock) return fromLock;
  }
  return "pnpm";
}

export function formatPmExecHint(pm: PackageManager, cmd: string): string {
  if (pm === "npm") return `npx ${cmd}`;
  if (pm === "bun") return `bunx ${cmd}`;
  return `pnpm exec ${cmd}`;
}
