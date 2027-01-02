import { z } from "zod";
import { QuatSchema, Vec3MetersSchema } from "./level";

export const HtmlSurfaceModeSchema = z.enum(["auto", "canvas-texture", "css3d"]);
export type HtmlSurfaceMode = z.infer<typeof HtmlSurfaceModeSchema>;

const SAFE_RELATIVE_PREFIXES = ["/", "./", "../"];

/**
 * Validates that an iframe URL uses `http:`, `https:`, or a relative path.
 * Explicitly rejects `javascript:`, `vbscript:`, `data:`, and other active schemes.
 */
function isSafeSurfaceUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    return false;
  }
  if (trimmed.startsWith("//")) {
    return false;
  }
  if (SAFE_RELATIVE_PREFIXES.some((prefix) => trimmed.startsWith(prefix))) {
    return true;
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return /^https?:\/\/[^\s/$.?#][^\s]*$/i.test(trimmed);
  }
  return true;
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
