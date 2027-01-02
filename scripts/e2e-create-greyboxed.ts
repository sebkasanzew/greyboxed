import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertCleanJson,
  countFiles,
  type ExecOutcome,
  execCapture,
  runReplaySmoke,
  verifyTarball,
} from "./lib/e2e-checks.ts";
import { isRecord } from "./lib/json-guards.ts";
import { packCreateGreyboxed, packFrameworkPrototype } from "./pack-framework-prototype.ts";

const BASE_TMP = "/tmp/greyboxed-ws7";
const PACK_DIR = `${BASE_TMP}-pack`;
const RUN_DIR = `${BASE_TMP}-run`;
const APP_DIR = `${BASE_TMP}-app`;
const INSPECT_DIR = `${BASE_TMP}-inspect`;
const TMP_DIRS = [PACK_DIR, RUN_DIR, APP_DIR, INSPECT_DIR] as const;

async function cleanTmpDirs(): Promise<void> {
  await Promise.all(TMP_DIRS.map((dir) => rm(dir, { recursive: true, force: true })));
}

async function runCliJsonOk(label: string, args: readonly string[], cwd: string) {
  const res = await execCapture("pnpm", ["exec", "greyboxed", ...args], cwd);
  const json = assertCleanJson(res, label, 0);
  if (json["ok"] !== true) throw new Error(`${label} ok !== true: ${res.stdout}`);
  return res;
}

async function installIsolatedApp(appDir: string, tarballPath: string): Promise<ExecOutcome> {
  const appPkgPath = path.join(appDir, "package.json");
  const appPkgRaw: unknown = JSON.parse(await readFile(appPkgPath, "utf8"));
  if (!isRecord(appPkgRaw) || !isRecord(appPkgRaw["dependencies"])) {
    throw new Error("Invalid scaffolded package.json");
  }
  const deps = { ...appPkgRaw["dependencies"], greyboxed: `file:${tarballPath}` };
  await writeFile(
    appPkgPath,
    `${JSON.stringify({ ...appPkgRaw, dependencies: deps }, null, 2)}\n`,
    "utf8",
  );
  const installRes = await execCapture(
    "pnpm",
    ["install", "--ignore-workspace", "--allow-build=@ast-grep/cli"],
    appDir,
  );
  if (installRes.exitCode !== 0) {
    throw new Error(`Isolated pnpm install failed:\n${installRes.stderr}\n${installRes.stdout}`);
  }
  await writeFile(
    path.join(appDir, "pnpm-workspace.yaml"),
    'allowBuilds:\n  "@ast-grep/cli": true\n',
    "utf8",
  );
  return installRes;
}

async function runNegativeGuardrailCheck(appDir: string): Promise<ExecOutcome> {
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

async function runBuild(appDir: string): Promise<ExecOutcome> {
  const buildRes = await execCapture("pnpm", ["build"], appDir);
  if (buildRes.exitCode !== 0) {
    throw new Error(`Vite build failed:\n${buildRes.stderr}\n${buildRes.stdout}`);
  }
  return buildRes;
}

async function main(): Promise<void> {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  await cleanTmpDirs();
  await mkdir(PACK_DIR, { recursive: true });
  await mkdir(RUN_DIR, { recursive: true });
  try {
    const frameworkPack = await packFrameworkPrototype(PACK_DIR);
    const createPack = await packCreateGreyboxed(PACK_DIR);
    const frameworkCheck = await verifyTarball(frameworkPack, "greyboxed", INSPECT_DIR, repoRoot);
    const createCheck = await verifyTarball(createPack, "create-greyboxed", INSPECT_DIR, repoRoot);

    const createBin = path.join(INSPECT_DIR, "create-greyboxed", "package", "dist", "index.js");
    const scaffoldRes = await execCapture(
      "node",
      [createBin, "my-3d-app", "--dir", APP_DIR, "--yes", "--json"],
      RUN_DIR,
    );
    const scaffoldJson = assertCleanJson(scaffoldRes, "create-greyboxed", 0);
    const fileCount = await countFiles(APP_DIR);
    if (fileCount > 10) throw new Error(`Scaffolded app has ${String(fileCount)} files (> 10).`);

    const installRes = await installIsolatedApp(APP_DIR, frameworkPack.tarballPath);
    const doctorRes = await runCliJsonOk("greyboxed doctor", ["doctor", "--json"], APP_DIR);
    const fastRes = await runCliJsonOk(
      "greyboxed check --fast",
      ["check", "--fast", "--json"],
      APP_DIR,
    );
    const fullRes = await runCliJsonOk(
      "greyboxed check --full",
      ["check", "--full", "--json"],
      APP_DIR,
    );
    const negRes = await runNegativeGuardrailCheck(APP_DIR);
    const buildRes = await runBuild(APP_DIR);
    const replay = await runReplaySmoke(APP_DIR);

    process.stdout.write(
      `${JSON.stringify(
        {
          ok: true,
          scaffoldFiles: fileCount,
          scaffoldOk: scaffoldJson["ok"],
          tarballs: {
            greyboxed: {
              tarballKb: Number((frameworkPack.tarballBytes / 1024).toFixed(1)),
              unpackedKb: Number((frameworkPack.unpackedBytes / 1024).toFixed(1)),
              fileCount: frameworkPack.fileCount,
              ...frameworkCheck,
            },
            "create-greyboxed": {
              tarballKb: Number((createPack.tarballBytes / 1024).toFixed(1)),
              unpackedKb: Number((createPack.unpackedBytes / 1024).toFixed(1)),
              fileCount: createPack.fileCount,
              ...createCheck,
            },
          },
          timingsMs: {
            scaffold: scaffoldRes.durationMs,
            install: installRes.durationMs,
            doctor: doctorRes.durationMs,
            checkFast: fastRes.durationMs,
            checkFull: fullRes.durationMs,
            negativeCatch: negRes.durationMs,
            build: buildRes.durationMs,
            replay: replay.durationMs,
          },
          replayHash: replay.hash,
        },
        null,
        2,
      )}\n`,
    );
  } finally {
    await cleanTmpDirs();
  }
}

await main();
