import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const AST_GREP_BIN = join(REPO_ROOT, "node_modules/.bin/ast-grep");
const HTML_RULE = join(REPO_ROOT, "packages/guardrails/rules/no-native-select-html.yml");
const TS_RULE = join(REPO_ROOT, "packages/guardrails/rules/no-native-select-ts.yml");

function toText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof Uint8Array) return Buffer.from(value).toString("utf8");
  return "";
}

function scanWithRule(
  rulePath: string,
  cwd: string,
  relativeTarget: string,
): { status: number; output: string } {
  try {
    const stdout = execFileSync(AST_GREP_BIN, ["scan", "--rule", rulePath, relativeTarget], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { status: 0, output: stdout };
  } catch (error: unknown) {
    if (error instanceof Error && "status" in error && "stdout" in error && "stderr" in error) {
      const status = typeof error.status === "number" ? error.status : 1;
      return { status, output: `${toText(error.stdout)}\n${toText(error.stderr)}` };
    }
    throw error;
  }
}

describe("no-native-select ast-grep guardrails", () => {
  const dirs: string[] = [];

  function makeTempFixture(
    relativePath: string,
    contents: string,
  ): { cwd: string; target: string } {
    const dir = mkdtempSync(join(tmpdir(), "gb-select-rule-"));
    dirs.push(dir);
    const fullPath = join(dir, relativePath);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, contents, "utf8");
    return { cwd: dir, target: relativePath };
  }

  afterEach(() => {
    while (dirs.length > 0) {
      const dir = dirs.pop();
      if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
    }
  });

  it("flags raw HTML <select> and allows @ui-sdk/web <ui-select>", () => {
    const bad = makeTempFixture(
      "packages/app/examples/bad.html",
      '<div class="controls"><select id="a"><option value="1">1</option></select></div>',
    );
    const badResult = scanWithRule(HTML_RULE, bad.cwd, bad.target);
    expect(badResult.status).not.toBe(0);
    expect(badResult.output).toContain("no-native-select-html");

    const good = makeTempFixture(
      "packages/app/examples/good.html",
      '<ui-select id="a"><ui-select-trigger><button>1</button></ui-select-trigger></ui-select>',
    );
    const goodResult = scanWithRule(HTML_RULE, good.cwd, good.target);
    expect(goodResult.status).toBe(0);
  });

  it("flags createElement('select') and HTMLSelectElement in TS while allowing createUiSelect", () => {
    const badCreate = makeTempFixture(
      "packages/app/src/bad-create.ts",
      'export const node = document.createElement("select");\n',
    );
    expect(scanWithRule(TS_RULE, badCreate.cwd, badCreate.target).status).not.toBe(0);

    const badType = makeTempFixture(
      "packages/app/examples/bad-type.ts",
      "export function read(el: HTMLSelectElement): string { return el.value; }\n",
    );
    expect(scanWithRule(TS_RULE, badType.cwd, badType.target).status).not.toBe(0);

    const badInstance = makeTempFixture(
      "packages/app/src/bad-inst.ts",
      "export const ok = (x: unknown) => x instanceof HTMLSelectElement;\n",
    );
    expect(scanWithRule(TS_RULE, badInstance.cwd, badInstance.target).status).not.toBe(0);

    const good = makeTempFixture(
      "packages/app/src/good.ts",
      'export const node = document.createElement("ui-select");\n',
    );
    expect(scanWithRule(TS_RULE, good.cwd, good.target).status).toBe(0);
  });
});
