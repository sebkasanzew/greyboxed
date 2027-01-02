import type { AssetAction, CheckProfile, LevelAction } from "../core/parser.ts";
import type { PackageManager } from "./package-manager.ts";

export interface ScriptCommandSpec {
  readonly id: string;
  readonly label: string;
  readonly command: string;
  readonly args: readonly string[];
}

export function resolveConsumerScriptCommand(
  kind: "dev" | "build" | "check",
  pm: PackageManager,
  options: { readonly profile?: CheckProfile } = {},
): ScriptCommandSpec {
  const command = pm === "npm" ? "npx" : pm === "bun" ? "bunx" : "pnpm";
  const prefixArgs = pm === "pnpm" ? ["exec", "greyboxed"] : ["greyboxed"];
  if (kind === "dev") {
    return {
      id: "app.dev",
      label: "Start Vite dev server",
      command,
      args: [...prefixArgs, "dev"],
    };
  }
  if (kind === "build") {
    return {
      id: "app.build",
      label: "Build consumer app with Vite",
      command,
      args: [...prefixArgs, "build"],
    };
  }
  const profile = options.profile ?? "fast";
  return {
    id: `check.${profile}`,
    label: `Run consumer check --${profile}`,
    command,
    args: [...prefixArgs, "check", `--${profile}`],
  };
}

export function resolveScriptCommand(
  kind: "dev" | "build" | "check" | "assets" | "levels",
  options: {
    readonly profile?: CheckProfile;
    readonly assetAction?: AssetAction;
    readonly levelAction?: LevelAction;
  } = {},
): ScriptCommandSpec {
  if (kind === "dev") {
    return { id: "app.dev", label: "Start dev server", command: "pnpm", args: ["dev"] };
  }
  if (kind === "build") {
    return {
      id: "app.build",
      label: "Build @greyboxed/app and check budgets",
      command: "pnpm",
      args: ["build"],
    };
  }
  if (kind === "check") {
    const profile = options.profile ?? "fast";
    return {
      id: `check.${profile}`,
      label: `Run check:${profile}`,
      command: "pnpm",
      args: [`check:${profile}`],
    };
  }
  if (kind === "assets") {
    const action = options.assetAction ?? "validate";
    return {
      id: `assets.${action}`,
      label: `Run assets:${action}`,
      command: "pnpm",
      args: [`assets:${action}`],
    };
  }
  const action = options.levelAction ?? "compile";
  return {
    id: `levels.${action}`,
    label: `Run levels:${action}`,
    command: "pnpm",
    args: [`levels:${action}`],
  };
}
