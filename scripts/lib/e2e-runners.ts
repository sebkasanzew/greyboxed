import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { assertCleanJson, countFiles, type ExecOutcome, execCapture } from "./e2e-checks.ts";
import { isRecord } from "./json-guards.ts";

export async function patchTarballDependency(appDir: string, tarballPath: string): Promise<void> {
  const appPkgPath = path.join(appDir, "package.json");
  const appPkgRaw: unknown = JSON.parse(await readFile(appPkgPath, "utf8"));
  if (!isRecord(appPkgRaw) || !isRecord(appPkgRaw["dependencies"])) {
    throw new Error(`Invalid scaffolded package.json in ${appDir}`);
  }
  const deps = { ...appPkgRaw["dependencies"], "@sebkas/greyboxed": `file:${tarballPath}` };
  await writeFile(
    appPkgPath,
    `${JSON.stringify({ ...appPkgRaw, dependencies: deps }, null, 2)}\n`,
    "utf8",
  );
}

export async function runCliJsonOk(
  cmd: string,
  prefixArgs: readonly string[],
  label: string,
  args: readonly string[],
  cwd: string,
): Promise<ExecOutcome> {
  const res = await execCapture(cmd, [...prefixArgs, ...args], cwd);
  const json = assertCleanJson(res, label, 0);
  if (json["ok"] !== true) throw new Error(`${label} ok !== true: ${res.stdout}`);
  return res;
}

export async function runNegativeGuardrailCheck(appDir: string): Promise<ExecOutcome> {
  const rulesPath = path.join(appDir, "src/sim/rules.ts");
  const originalRules = await readFile(rulesPath, "utf8");
  try {
    await writeFile(
      rulesPath,
      `${originalRules}\nexport function forbiddenRandom(): number {\n  return Math.random();\n}\n`,
      "utf8",
    );
    const negRes = await execCapture(
      "pnpm",
      ["exec", "greyboxed", "check", "--full", "--json"],
      appDir,
    );
    const negJson = assertCleanJson(negRes, "negative guardrail check", 1);
    const events = Array.isArray(negJson["events"]) ? negJson["events"] : [];
    const caught = events.some(
      (evt) =>
        isRecord(evt) && evt["type"] === "diagnostic" && evt["code"] === "no-math-random-in-sim",
    );
    if (!caught) {
      throw new Error(`Expected no-math-random-in-sim diagnostic, got:\n${negRes.stdout}`);
    }
    return negRes;
  } finally {
    await writeFile(rulesPath, originalRules, "utf8");
  }
}

export async function scaffoldAndVerifyCount(
  createBin: string,
  runDir: string,
  appDir: string,
  appName: string,
  pm: "pnpm" | "npm" | "bun",
  expectedFiles: number,
): Promise<ExecOutcome> {
  const scaffoldRes = await execCapture(
    "node",
    [createBin, appName, "--pm", pm, "--dir", appDir, "--yes", "--json"],
    runDir,
  );
  assertCleanJson(scaffoldRes, `create-greyboxed (${pm})`, 0);
  const fileCount = await countFiles(appDir);
  if (fileCount !== expectedFiles) {
    throw new Error(
      `Expected ${String(expectedFiles)} scaffold files for ${pm}, got ${String(fileCount)}.`,
    );
  }
  return scaffoldRes;
}
