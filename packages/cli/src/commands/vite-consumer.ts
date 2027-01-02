import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { type CliEventSink, EXIT_FAILURE, EXIT_OK, type ExitCode } from "../core/events.ts";
import { syncAgentRulesBlock } from "./agent-rules.ts";
import { isRecord } from "./doctor-deps.ts";

interface ViteServerLike {
  listen(): Promise<unknown>;
  printUrls(): void;
}

interface ViteApi {
  build(config: Record<string, unknown>): Promise<unknown>;
  createServer(config: Record<string, unknown>): Promise<ViteServerLike>;
}

function hasCustomViteConfig(cwd: string): boolean {
  return ["vite.config.ts", "vite.config.mts", "vite.config.js", "vite.config.mjs"].some((name) =>
    existsSync(path.join(cwd, name)),
  );
}

function isViteServerLike(value: unknown): value is ViteServerLike {
  return (
    isRecord(value) &&
    typeof value["listen"] === "function" &&
    typeof value["printUrls"] === "function"
  );
}

function resolveFromConsumer(cwd: string, specifier: string): string | null {
  const consumerRequire = createRequire(path.join(cwd, "package.json"));
  try {
    return consumerRequire.resolve(specifier);
  } catch {
    return null;
  }
}

async function loadViteApi(cwd: string): Promise<ViteApi> {
  const viteEntry = resolveFromConsumer(cwd, "vite");
  if (viteEntry === null) {
    throw new Error(`Vite is not installed or resolvable from ${cwd}.`);
  }
  const mod: unknown = await import(pathToFileURL(viteEntry).href);
  if (!isRecord(mod)) {
    throw new Error("Could not load Vite Node API.");
  }
  const buildFn = mod["build"];
  const createServerFn = mod["createServer"];
  if (typeof buildFn !== "function" || typeof createServerFn !== "function") {
    throw new Error("Could not load Vite Node API (expected build and createServer exports).");
  }
  return {
    async build(config: Record<string, unknown>): Promise<unknown> {
      const result: unknown = await buildFn(config);
      return result;
    },
    async createServer(config: Record<string, unknown>): Promise<ViteServerLike> {
      const server: unknown = await createServerFn(config);
      if (!isViteServerLike(server)) {
        throw new Error("Vite createServer did not return a valid server object.");
      }
      return server;
    },
  };
}

async function loadDefaultVitePlugin(cwd: string): Promise<unknown[]> {
  const gbViteEntry = resolveFromConsumer(cwd, "@sebkas/greyboxed/vite");
  if (gbViteEntry === null) {
    return [];
  }
  const mod: unknown = await import(pathToFileURL(gbViteEntry).href);
  if (!isRecord(mod)) {
    return [];
  }
  const pluginFactory = mod["greyboxedVitePlugin"];
  if (typeof pluginFactory !== "function") {
    return [];
  }
  const plugin: unknown = pluginFactory();
  return [plugin];
}

async function resolveConsumerViteConfig(
  cwd: string,
  silent: boolean,
): Promise<Record<string, unknown>> {
  const logLevel = silent ? { logLevel: "silent" } : {};
  if (hasCustomViteConfig(cwd)) {
    return { root: cwd, ...logLevel };
  }
  const plugins = await loadDefaultVitePlugin(cwd);
  return { root: cwd, configFile: false, plugins, ...logLevel };
}

function emitViteFailure(
  sink: CliEventSink,
  stepId: string,
  startedAt: number,
  error: unknown,
): ExitCode {
  const message = error instanceof Error ? error.message : String(error);
  sink.emit({
    type: "step:done",
    id: stepId,
    status: "fail",
    durationMs: Date.now() - startedAt,
    detail: message.slice(0, 400),
    remediation: "Ensure vite and @sebkas/greyboxed are installed in node_modules.",
    timestampMs: Date.now(),
  });
  sink.emit({
    type: "summary",
    command: stepId,
    ok: false,
    exitCode: EXIT_FAILURE,
    durationMs: Date.now() - startedAt,
    counts: { ok: 0, warn: 0, fail: 1, skip: 0 },
    timestampMs: Date.now(),
  });
  return EXIT_FAILURE;
}

export async function handleConsumerVite(
  sink: CliEventSink,
  kind: "dev" | "build",
  cwd: string,
  startedAt: number,
  silent = false,
): Promise<ExitCode> {
  const stepId = `app.${kind}`;
  sink.emit({
    type: "step:start",
    id: stepId,
    label: kind === "dev" ? "Start Vite dev server" : "Build consumer app with Vite",
    detail: cwd,
    timestampMs: Date.now(),
  });

  try {
    if (kind === "dev") {
      await syncAgentRulesBlock(cwd);
    }
    const vite = await loadViteApi(cwd);
    const viteConfig = await resolveConsumerViteConfig(cwd, silent);
    if (kind === "build") {
      await vite.build(viteConfig);
    } else {
      const server = await vite.createServer(viteConfig);
      await server.listen();
      server.printUrls();
    }
    const detail =
      kind === "dev"
        ? "Dev server listening"
        : hasCustomViteConfig(cwd)
          ? "Built using consumer vite.config"
          : "Built using default greyboxedVitePlugin()";
    sink.emit({
      type: "step:done",
      id: stepId,
      status: "ok",
      durationMs: Date.now() - startedAt,
      detail,
      timestampMs: Date.now(),
    });
    sink.emit({
      type: "summary",
      command: stepId,
      ok: true,
      exitCode: EXIT_OK,
      durationMs: Date.now() - startedAt,
      counts: { ok: 1, warn: 0, fail: 0, skip: 0 },
      timestampMs: Date.now(),
    });
    return EXIT_OK;
  } catch (error) {
    return emitViteFailure(sink, stepId, startedAt, error);
  }
}
