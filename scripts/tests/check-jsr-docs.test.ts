import { describe, expect, it } from "vitest";
import {
  buildWorkspaceImportMap,
  isAllowlistedMissingExplicitType,
  isAllowlistedPrivateTypeRef,
  parseDenoDocLintOutput,
  stripAnsi,
} from "../lib/jsr-docs.ts";
import { analyzeDenoDocJson, computeCoveragePercent } from "../lib/jsr-docs-format.ts";

const REPO_ROOT = "/repo/greyboxed";

describe("jsr-docs helpers", () => {
  it("strips ANSI escape codes from deno output", () => {
    expect(stripAnsi("\u001b[31merror[missing-return-type]\u001b[0m: missing")).toBe(
      "error[missing-return-type]: missing",
    );
  });

  it("builds file:// import map entries for all workspace packages", () => {
    const map = buildWorkspaceImportMap(REPO_ROOT);
    expect(map.imports["@greyboxed/contracts"]).toBe(
      "file:///repo/greyboxed/packages/contracts/src/index.ts",
    );
    expect(map.imports["@greyboxed/contracts/testing"]).toBe(
      "file:///repo/greyboxed/packages/contracts/testing/index.ts",
    );
    expect(map.imports["@greyboxed/workbench"]).toBe(
      "file:///repo/greyboxed/packages/workbench/src/index.ts",
    );
  });

  it("allowlists only the 7 *Brand unique symbols in packages/contracts/src/units.ts", () => {
    expect(isAllowlistedPrivateTypeRef("packages/contracts/src/units.ts", "metersBrand")).toBe(
      true,
    );
    expect(isAllowlistedPrivateTypeRef("packages/contracts/src/units.ts", "seedBrand")).toBe(true);
    expect(isAllowlistedPrivateTypeRef("packages/contracts/src/units.ts", "otherBrand")).toBe(
      false,
    );
    expect(isAllowlistedPrivateTypeRef("packages/contracts/src/units.ts", "HelperType")).toBe(
      false,
    );
    expect(isAllowlistedPrivateTypeRef("packages/sim/src/units.ts", "metersBrand")).toBe(false);
  });

  it("allowlists only *Schema constants for missing-explicit-type", () => {
    expect(isAllowlistedMissingExplicitType("GameConfigSchema")).toBe(true);
    expect(isAllowlistedMissingExplicitType("Schema")).toBe(false);
    expect(isAllowlistedMissingExplicitType("PEER_A_ENTITY_ID")).toBe(false);
    expect(isAllowlistedMissingExplicitType("")).toBe(false);
  });

  it("parses deno doc --lint diagnostics and enforces strict allowlists", () => {
    const output = [
      'Warning Import "zod" not a dependency',
      "\u001b[31merror[private-type-ref]\u001b[0m: public type 'Meters' references private type 'metersBrand'",
      `  --> ${REPO_ROOT}/packages/contracts/src/units.ts:9:1`,
      "   |",
      " 9 | export type Meters = number & { readonly [metersBrand]: true };",
      "   | ^",
      "error[private-type-ref]: public type 'pack' references private type 'TransformSource'",
      `  --> ${REPO_ROOT}/packages/contracts/src/transform-buffer.ts:49:1`,
      "   |",
      "49 | export function pack(items: readonly TransformSource[]): void {",
      "   | ^",
      "error[missing-explicit-type]: exported symbol is missing an explicit type annotation",
      `  --> ${REPO_ROOT}/packages/contracts/src/schemas.ts:24:14`,
      "   |",
      "24 | export const GameConfigSchema = z.object({});",
      "   |              ^",
      "error[missing-explicit-type]: exported symbol is missing an explicit type annotation",
      `  --> ${REPO_ROOT}/packages/sim/src/rollback-arena-helpers.ts:31:14`,
      "   |",
      "31 | export const PEER_A_ENTITY_ID = PLAYER_ENTITY_ID;",
      "   |              ^",
      "error[missing-return-type]: exported function is missing return type annotation",
      `  --> ${REPO_ROOT}/packages/sim/src/foo.ts:10:1`,
      "   |",
      "10 | export function computeValue() {",
      "   |                 ^",
      "error[missing-jsdoc]: exported symbol is missing JSDoc documentation",
      `  --> ${REPO_ROOT}/packages/contracts/src/constants.ts:4:14`,
      "   |",
      " 4 | export const FIXED_TIMESTEP_SECONDS = 1;",
      "   |              ^",
    ].join("\n");

    const parsed = parseDenoDocLintOutput(output, REPO_ROOT, "@greyboxed/contracts");
    expect(parsed.warnings).toEqual(['Warning Import "zod" not a dependency']);
    expect(parsed.allowlistedBrandCount).toBe(1);
    expect(parsed.allowlistedSchemaCount).toBe(1);
    expect(parsed.lintMissingJsdocCount).toBe(1);
    expect(parsed.errors).toEqual([
      {
        packageName: "@greyboxed/contracts",
        code: "private-type-ref",
        file: "packages/contracts/src/transform-buffer.ts",
        line: 49,
        symbol: "TransformSource",
        message: "public type 'pack' references private type 'TransformSource'",
      },
      {
        packageName: "@greyboxed/contracts",
        code: "missing-explicit-type",
        file: "packages/sim/src/rollback-arena-helpers.ts",
        line: 31,
        symbol: "PEER_A_ENTITY_ID",
        message: "exported symbol is missing an explicit type annotation",
      },
      {
        packageName: "@greyboxed/contracts",
        code: "missing-return-type",
        file: "packages/sim/src/foo.ts",
        line: 10,
        symbol: "computeValue",
        message: "exported function is missing return type annotation",
      },
    ]);
  });

  it("analyzes deno doc --json v2 nodes for top-level exported fn/class JSDoc and coverage %", () => {
    const json = JSON.stringify({
      version: 2,
      nodes: {
        [`file://${REPO_ROOT}/packages/demo/src/index.ts`]: {
          symbols: [
            {
              name: "documentedFn",
              declarations: [
                {
                  declarationKind: "export",
                  kind: "function",
                  location: { filename: `file://${REPO_ROOT}/packages/demo/src/a.ts`, line: 10 },
                  jsDoc: { doc: "Does something useful." },
                },
              ],
            },
            {
              name: "UndocumentedClass",
              declarations: [
                {
                  declarationKind: "export",
                  kind: "class",
                  location: { filename: `file://${REPO_ROOT}/packages/demo/src/b.ts`, line: 22 },
                },
              ],
            },
            {
              name: "privateHelper",
              declarations: [
                {
                  declarationKind: "private",
                  kind: "function",
                  location: { filename: `file://${REPO_ROOT}/packages/demo/src/c.ts`, line: 3 },
                },
              ],
            },
            {
              name: "SomeType",
              declarations: [
                {
                  declarationKind: "export",
                  kind: "typeAlias",
                  location: { filename: `file://${REPO_ROOT}/packages/demo/src/d.ts`, line: 5 },
                },
              ],
            },
            {
              name: "reExportedImport",
              declarations: [
                {
                  declarationKind: "export",
                  kind: "import",
                },
              ],
            },
          ],
        },
      },
    });

    const analyzed = analyzeDenoDocJson(json, REPO_ROOT, "@greyboxed/demo");
    expect(analyzed.exportedTotal).toBe(3);
    expect(analyzed.exportedDocumented).toBe(1);
    expect(analyzed.topLevelFnClassTotal).toBe(2);
    expect(analyzed.topLevelFnClassDocumented).toBe(1);
    expect(analyzed.exportedSymbolNames).toEqual(["documentedFn", "UndocumentedClass", "SomeType"]);
    expect(computeCoveragePercent(analyzed.exportedDocumented, analyzed.exportedTotal)).toBe(33.3);
    expect(analyzed.errors).toEqual([
      {
        packageName: "@greyboxed/demo",
        code: "missing-fn-class-jsdoc",
        file: "packages/demo/src/b.ts",
        line: 22,
        symbol: "UndocumentedClass",
        message: "exported class 'UndocumentedClass' is missing JSDoc documentation",
      },
    ]);
  });

  it("skips cross-package private-type-ref diagnostics outside packageSrcPrefix or in sibling exports", () => {
    const output = [
      "error[private-type-ref]: public type 'bar' references private type 'ForeignType'",
      `  --> ${REPO_ROOT}/packages/contracts/src/a.ts:5:1`,
      "   |",
      " 5 | export function bar(): ForeignType {",
      "   | ^",
      "error[private-type-ref]: public type 'baz' references private type 'SiblingType'",
      `  --> ${REPO_ROOT}/packages/sim/src/b.ts:8:1`,
      "   |",
      " 8 | export function baz(): SiblingType {",
      "   | ^",
      "error[private-type-ref]: public type 'qux' references private type 'LocalPrivateType'",
      `  --> ${REPO_ROOT}/packages/sim/src/c.ts:12:1`,
      "   |",
      "12 | export function qux(): LocalPrivateType {",
      "   | ^",
    ].join("\n");

    const parsed = parseDenoDocLintOutput(output, REPO_ROOT, "@greyboxed/sim", {
      packageSrcPrefix: "packages/sim/",
      siblingExportedSymbols: new Set(["SiblingType"]),
    });
    expect(parsed.errors).toEqual([
      {
        packageName: "@greyboxed/sim",
        code: "private-type-ref",
        file: "packages/sim/src/c.ts",
        line: 12,
        symbol: "LocalPrivateType",
        message: "public type 'qux' references private type 'LocalPrivateType'",
      },
    ]);
  });
});
