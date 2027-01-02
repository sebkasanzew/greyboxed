import type { Plugin, UserConfig } from "vite";
import type { GreyboxedConfig } from "./config";

const RAPIER_PACKAGE = "@dimforge/rapier3d-deterministic-compat";
const RAPIER_CHUNK_PATTERN = /@dimforge\/rapier3d-deterministic-compat/;

export interface GreyboxedVitePluginOptions {
  readonly config?: GreyboxedConfig;
  readonly optimizeDepsInclude?: readonly string[];
}

export interface GreyboxedVitePlugin extends Plugin {
  readonly name: "greyboxed";
  config(): UserConfig;
}

/**
 * Configures Vite 8 / Rolldown defaults for greyboxed consumer apps:
 * - ES module worker output (required for WASM / top-level await workers)
 * - Dedicated `rapier-runtime` chunk isolating base64-inlined Rapier WASM
 * - `resolve.dedupe: ["three"]` to avoid duplicate Three.js instances
 * - `optimizeDeps.exclude` for Rapier so dev pre-bundling never mangles WASM init
 */
export function greyboxedVitePlugin(options: GreyboxedVitePluginOptions = {}): GreyboxedVitePlugin {
  const userConfig: UserConfig = {
    build: {
      target: "es2023",
      chunkSizeWarningLimit: Number.POSITIVE_INFINITY,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: "rapier-runtime",
                test: RAPIER_CHUNK_PATTERN,
              },
            ],
          },
        },
      },
    },
    worker: {
      format: "es",
    },
    resolve: {
      dedupe: ["three"],
    },
    optimizeDeps: {
      exclude: [RAPIER_PACKAGE],
      ...(options.optimizeDepsInclude === undefined
        ? {}
        : { include: [...options.optimizeDepsInclude] }),
    },
    ...(options.config === undefined
      ? {}
      : {
          define: {
            __GREYBOXED_CONFIG__: JSON.stringify(options.config),
          },
        }),
  };

  return {
    name: "greyboxed",
    config() {
      return userConfig;
    },
  };
}
