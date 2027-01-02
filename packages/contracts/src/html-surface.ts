import { z } from "zod";
import { QuatSchema, Vec3MetersSchema } from "./level";

export const HtmlSurfaceModeSchema = z.enum(["auto", "canvas-texture", "css3d"]);
export type HtmlSurfaceMode = z.infer<typeof HtmlSurfaceModeSchema>;

const URL_PARSE_BASE = "https://example.invalid";

// packages/contracts targets lib: ["ES2023"] without DOM types, while Node 24+ and
// browsers always expose the WHATWG URL constructor globally.
declare const URL: new (input: string, base?: string) => { readonly protocol: string };

/** Returns true if `value` contains any ASCII C0 control character or DEL (`0x7f`). */
export function hasAsciiControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/**
 * Validates that a URL resolves to `http:` or `https:` (or a safe relative path).
 * Rejects ASCII C0/DEL control characters (tabs, newlines, CR), protocol-relative
 * `//` or `/\`, and active schemes (`javascript:`, `vbscript:`, `data:`, etc.).
 */
export function isSafeSurfaceUrl(rawUrl: string): boolean {
  if (hasAsciiControlChar(rawUrl)) {
    return false;
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    return false;
  }
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\") || trimmed.startsWith("\\")) {
    return false;
  }
  try {
    const parsed = new URL(trimmed, URL_PARSE_BASE);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

const InlineHtmlSurfaceSourceSchema = z
  .object({
    kind: z.literal("inline"),
    html: z.string().min(1).optional(),
    elementId: z.string().min(1).optional(),
  })
  .refine(
    (source) => source.html !== undefined || source.elementId !== undefined,
    "Inline HTML surface source requires at least one of `html` or `elementId`.",
  );

const IframeHtmlSurfaceSourceSchema = z.object({
  kind: z.literal("iframe"),
  url: z
    .string()
    .min(1)
    .refine(isSafeSurfaceUrl, "Surface iframe URL must be relative, http:, or https:."),
  title: z.string().min(1),
  sandbox: z.string().optional(),
  allow: z.string().optional(),
});

export const HtmlSurfaceSourceSchema = z.discriminatedUnion("kind", [
  InlineHtmlSurfaceSourceSchema,
  IframeHtmlSurfaceSourceSchema,
]);
export type HtmlSurfaceSource = z.infer<typeof HtmlSurfaceSourceSchema>;

export const HtmlSurfaceSpecSchema = z.object({
  id: z.string().min(1),
  position: Vec3MetersSchema,
  rotation: QuatSchema.optional(),
  widthMeters: z.number().finite().positive(),
  heightMeters: z.number().finite().positive(),
  pixelWidth: z.number().int().positive(),
  pixelHeight: z.number().int().positive(),
  source: HtmlSurfaceSourceSchema,
  mode: HtmlSurfaceModeSchema.default("auto"),
  interactive: z.boolean().default(true),
});

export type HtmlSurfaceSpec = z.infer<typeof HtmlSurfaceSpecSchema>;
export type HtmlSurfaceSpecInput = z.input<typeof HtmlSurfaceSpecSchema>;
