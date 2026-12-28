import { fal } from "@fal-ai/client";
import { isRecord, readString } from "./json-guards.ts";

export type ImageProviderKind = "fal" | "openai-compatible" | "local-http";
export type Model3DProviderKind = "fal" | "local-http";

interface ImageGenerationRequest {
  readonly prompt: string;
  readonly negativePrompt?: string;
  readonly model?: string;
}

interface Model3DGenerationRequest {
  readonly conceptPng: Uint8Array;
  readonly prompt: string;
  readonly model?: string;
}

export interface ImageProvider {
  readonly name: string;
  generateConceptImage(request: ImageGenerationRequest): Promise<Uint8Array>;
}

export interface Model3DProvider {
  readonly name: string;
  generateGlbFromImage(request: Model3DGenerationRequest): Promise<Uint8Array>;
}

interface ProviderEnvConfig {
  readonly falKey?: string;
  readonly imageBaseUrl?: string;
  readonly imageApiKey?: string;
  readonly imageModel?: string;
  readonly model3dBaseUrl?: string;
  readonly model3dApiKey?: string;
  readonly model3dModel?: string;
}

const FAL_3D_MODEL_ALIASES: Record<string, string> = {
  "trellis-2": "fal-ai/trellis-2",
  hunyuan3d: "fal-ai/hunyuan3d/v3.1",
  rodin: "fal-ai/hyper3d/rodin/v2.5",
  meshy: "fal-ai/meshy/v7/image-to-3d",
  tripo: "fal-ai/tripo3d/v3.1/image-to-3d",
};

const URL_CANDIDATE_KEYS = ["url", "model_mesh", "mesh", "glb", "images", "image", "data"] as const;

async function fetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to download asset from ${url} (${response.status})`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

function extractUrlFromValue(val: unknown): string | undefined {
  if (typeof val === "string" && val.startsWith("http")) return val;
  if (Array.isArray(val) && val.length > 0) return extractUrlFromUnknown(val[0]);
  return isRecord(val) ? extractUrlFromUnknown(val) : undefined;
}

function extractUrlFromUnknown(payload: unknown): string | undefined {
  if (!isRecord(payload)) return undefined;
  for (const key of URL_CANDIDATE_KEYS) {
    const found = extractUrlFromValue(payload[key]);
    if (found) return found;
  }
  return undefined;
}

function ensureFalConfigured(falKey?: string): void {
  const key = falKey ?? process.env["FAL_KEY"];
  if (!key) {
    throw new Error(
      "FAL_KEY is required when using the fal provider. Set FAL_KEY or use a local provider.",
    );
  }
  fal.config({ credentials: key });
}

async function postLocalEndpoint(
  url: string,
  apiKey: string | undefined,
  body: unknown,
  base64Key: string,
  label: string,
): Promise<Uint8Array> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (apiKey) headers["authorization"] = `Bearer ${apiKey}`;
  const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
  if (!response.ok) {
    throw new Error(`${label} request failed (${response.status}): ${await response.text()}`);
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    return new Uint8Array(await response.arrayBuffer());
  }
  const json: unknown = await response.json();
  if (isRecord(json)) {
    const b64 = readString(json, base64Key);
    if (b64) return new Uint8Array(Buffer.from(b64, "base64"));
    const remoteUrl = readString(json, "url");
    if (remoteUrl) return fetchBytes(remoteUrl);
  }
  throw new Error(`${label} response missing ${base64Key} or url`);
}

async function decodeOpenAiImagePayload(json: unknown): Promise<Uint8Array> {
  const first: unknown =
    isRecord(json) && Array.isArray(json["data"]) ? json["data"][0] : undefined;
  if (isRecord(first)) {
    const b64 = readString(first, "b64_json");
    if (b64) return new Uint8Array(Buffer.from(b64, "base64"));
    const url = readString(first, "url");
    if (url) return fetchBytes(url);
  }
  throw new Error("openai-compatible image provider returned neither b64_json nor url");
}

function createOpenAiImageProvider(config: ProviderEnvConfig): ImageProvider {
  const baseUrl = (config.imageBaseUrl ?? "http://localhost:1234").replace(/\/+$/, "");
  return {
    name: "openai-compatible",
    async generateConceptImage(request) {
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (config.imageApiKey) headers["authorization"] = `Bearer ${config.imageApiKey}`;
      const response = await fetch(`${baseUrl}/v1/images/generations`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: request.model ?? config.imageModel ?? "default",
          prompt: request.prompt,
          n: 1,
          size: "1024x1024",
          response_format: "b64_json",
        }),
      });
      if (!response.ok) {
        throw new Error(
          `openai-compatible image request failed (${response.status}): ${await response.text()}`,
        );
      }
      return decodeOpenAiImagePayload(await response.json());
    },
  };
}

export function readProviderEnvConfig(): ProviderEnvConfig {
  const e = process.env;
  return {
    ...(e["FAL_KEY"] ? { falKey: e["FAL_KEY"] } : {}),
    ...(e["ASSET_IMAGE_BASE_URL"] ? { imageBaseUrl: e["ASSET_IMAGE_BASE_URL"] } : {}),
    ...(e["ASSET_IMAGE_API_KEY"] ? { imageApiKey: e["ASSET_IMAGE_API_KEY"] } : {}),
    ...(e["ASSET_IMAGE_MODEL"] ? { imageModel: e["ASSET_IMAGE_MODEL"] } : {}),
    ...(e["ASSET_3D_BASE_URL"] ? { model3dBaseUrl: e["ASSET_3D_BASE_URL"] } : {}),
    ...(e["ASSET_3D_API_KEY"] ? { model3dApiKey: e["ASSET_3D_API_KEY"] } : {}),
    ...(e["ASSET_3D_MODEL"] ? { model3dModel: e["ASSET_3D_MODEL"] } : {}),
  };
}

export function createImageProvider(
  kind: ImageProviderKind,
  config: ProviderEnvConfig = {},
): ImageProvider {
  if (kind === "openai-compatible") return createOpenAiImageProvider(config);
  if (kind === "local-http") {
    const baseUrl = (config.imageBaseUrl ?? "http://localhost:8188").replace(/\/+$/, "");
    return {
      name: "local-http",
      generateConceptImage: (request) =>
        postLocalEndpoint(
          `${baseUrl}/generate-image`,
          config.imageApiKey,
          request,
          "imageBase64",
          "local-http image",
        ),
    };
  }
  return {
    name: "fal",
    async generateConceptImage(request) {
      ensureFalConfigured(config.falKey);
      const model = request.model ?? config.imageModel ?? "fal-ai/flux/schnell";
      const result = await fal.subscribe(model, {
        input: {
          prompt: request.prompt,
          ...(request.negativePrompt ? { negative_prompt: request.negativePrompt } : {}),
          image_size: "square_hd",
        },
      });
      const url = extractUrlFromUnknown(result.data);
      if (!url) throw new Error(`fal image provider (${model}) returned no image URL`);
      return fetchBytes(url);
    },
  };
}

export function createModel3DProvider(
  kind: Model3DProviderKind,
  config: ProviderEnvConfig = {},
): Model3DProvider {
  if (kind === "local-http") {
    const baseUrl = (config.model3dBaseUrl ?? "http://localhost:8000").replace(/\/+$/, "");
    return {
      name: "local-http",
      generateGlbFromImage: (request) =>
        postLocalEndpoint(
          `${baseUrl}/generate`,
          config.model3dApiKey,
          {
            imageBase64: Buffer.from(request.conceptPng).toString("base64"),
            prompt: request.prompt,
            model: request.model ?? config.model3dModel ?? "trellis-2",
          },
          "glbBase64",
          "local-http 3D",
        ),
    };
  }
  return {
    name: "fal",
    async generateGlbFromImage(request) {
      ensureFalConfigured(config.falKey);
      const requested = request.model ?? config.model3dModel ?? "trellis-2";
      const endpoint = FAL_3D_MODEL_ALIASES[requested] ?? requested;
      const blob = new Blob([new Uint8Array(request.conceptPng)], { type: "image/png" });
      const imageUrl = await fal.storage.upload(blob);
      const result = await fal.subscribe(endpoint, {
        input: { image_url: imageUrl, prompt: request.prompt },
      });
      const glbUrl = extractUrlFromUnknown(result.data);
      if (!glbUrl) throw new Error(`fal 3D provider (${endpoint}) returned no .glb URL`);
      return fetchBytes(glbUrl);
    },
  };
}
