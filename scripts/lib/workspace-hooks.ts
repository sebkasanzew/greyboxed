import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

let installed = false;

function tryResolveTsFile(parentUrl: string, specifier: string): string | null {
  const base = path.resolve(path.dirname(fileURLToPath(parentUrl)), specifier);
  const tsFile = `${base}.ts`;
  if (existsSync(tsFile)) return pathToFileURL(tsFile).href;
  const indexFile = path.join(base, "index.ts");
  return existsSync(indexFile) ? pathToFileURL(indexFile).href : null;
}

export function registerWorkspaceHooks(): void {
  if (installed) {
    return;
  }
  installed = true;
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const workspaceEntries = new Map<string, string>([
    ["@greyboxed/contracts", path.join(repoRoot, "packages/contracts/src/index.ts")],
    ["@greyboxed/sim", path.join(repoRoot, "packages/sim/src/index.ts")],
  ]);

  registerHooks({
    resolve(specifier, context, nextResolve) {
      const mapped = workspaceEntries.get(specifier);
      if (mapped !== undefined) {
        return { url: pathToFileURL(mapped).href, shortCircuit: true };
      }
      if (
        specifier.startsWith(".") &&
        context.parentURL?.startsWith("file://") &&
        path.extname(specifier) === ""
      ) {
        const hit = tryResolveTsFile(context.parentURL, specifier);
        if (hit !== null) return { url: hit, shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
  });
}

export function parseFlagCliArgs(
  argv: readonly string[],
  allowedFlags: readonly string[],
  usage: string,
): { readonly positional: string; readonly flags: ReadonlyMap<string, string> } {
  const allowed = new Set(allowedFlags);
  const flags = new Map<string, string>();
  let positional: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg !== undefined && allowed.has(arg)) {
      const value = argv[i + 1];
      if (value === undefined) throw new Error(`Missing value for ${arg}\n${usage}`);
      flags.set(arg, value);
      i += 1;
    } else if (arg !== undefined && !arg.startsWith("--") && positional === undefined) {
      positional = arg;
    } else {
      throw new Error(`Unexpected argument: ${String(arg)}\n${usage}`);
    }
  }
  if (positional === undefined) {
    throw new Error(usage);
  }
  return { positional, flags };
}
