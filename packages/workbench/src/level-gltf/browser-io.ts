import type { LevelConfig } from "@greyboxed/contracts";
import type { CompiledLevelResult, CompileLevelOptions } from "./compile";

export interface RoundTripReport {
  readonly byteLength: number;
  readonly nodeCount: number;
  readonly warningCount: number;
  readonly lossless: boolean;
  readonly diffs: readonly string[];
}

export async function compileLevelFromGlbBytes(
  bytes: Uint8Array,
  options?: CompileLevelOptions,
): Promise<CompiledLevelResult> {
  const [{ WebIO }, { compileLevelDocument }] = await Promise.all([
    import("@gltf-transform/core"),
    import("./compile"),
  ]);
  const io = new WebIO();
  const doc = await io.readBinary(bytes);
  return compileLevelDocument(doc, options);
}

export async function exportLevelToGlbBytes(level: LevelConfig): Promise<Uint8Array> {
  const [{ WebIO }, { exportLevelDocument }] = await Promise.all([
    import("@gltf-transform/core"),
    import("./export"),
  ]);
  const io = new WebIO();
  const doc = exportLevelDocument(level);
  return io.writeBinary(doc);
}

export async function inspectLevelRoundTrip(level: LevelConfig): Promise<RoundTripReport> {
  const [{ WebIO }, { exportLevelDocument }, { compileLevelDocument }, { diffLevels }] =
    await Promise.all([
      import("@gltf-transform/core"),
      import("./export"),
      import("./compile"),
      import("./compare"),
    ]);
  const io = new WebIO();
  const exportedDoc = exportLevelDocument(level);
  const nodeCount = exportedDoc.getRoot().listNodes().length;
  const bytes = await io.writeBinary(exportedDoc);
  const reimportedDoc = await io.readBinary(bytes);
  const compiled = compileLevelDocument(reimportedDoc);
  const diffs = diffLevels(level, compiled.level);
  return {
    byteLength: bytes.byteLength,
    nodeCount,
    warningCount: compiled.warnings.length,
    lossless: diffs.length === 0,
    diffs,
  };
}
