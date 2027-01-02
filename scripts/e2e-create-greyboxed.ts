import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execCapture, runReplaySmoke, verifyTarball } from "./lib/e2e-checks.ts";
import {
  patchTarballDependency,
  runCliJsonOk,
  runNegativeGuardrailCheck,
  scaffoldAndVerifyCount,
} from "./lib/e2e-runners.ts";
import { packCreateGreyboxed, packFrameworkPrototype } from "./pack-framework-prototype.ts";

const BASE_TMP = "/tmp/greyboxed-e2e";
const PACK_DIR = `${BASE_TMP}-pack`;
const RUN_DIR = `${BASE_TMP}-run`;
const INSPECT_DIR = `${BASE_TMP}-inspect`;
const PNPM_APP_DIR = `${BASE_TMP}-app-pnpm`;
const NPM_APP_DIR = `${BASE_TMP}-app-npm`;
const BUN_APP_DIR = `${BASE_TMP}-app-bun`;
const TMP_DIRS = [PACK_DIR, RUN_DIR, INSPECT_DIR, PNPM_APP_DIR, NPM_APP_DIR, BUN_APP_DIR] as const;

async function cleanTmpDirs(): Promise<void> {
  await Promise.all(TMP_DIRS.map((dir) => rm(dir, { recursive: true, force: true })));
}

async function runPnpmE2e(createBin: string, tarballPath: string) {
  const scaffoldRes = await scaffoldAndVerifyCount(
    createBin,
    RUN_DIR,
    PNPM_APP_DIR,
    "my-3d-app",
    "pnpm",
    10,
  );
  await patchTarballDependency(PNPM_APP_DIR, tarballPath);
  const installRes = await execCapture(
    "pnpm",
    ["install", "--ignore-workspace", "--allow-build=@ast-grep/cli"],
    PNPM_APP_DIR,
  );
  if (installRes.exitCode !== 0) {
    throw new Error(`pnpm install failed:\n${installRes.stderr}\n${installRes.stdout}`);
  }
  const run = (label: string, args: readonly string[]) =>
    runCliJsonOk("pnpm", ["exec", "greyboxed"], label, args, PNPM_APP_DIR);
  const doctorRes = await run("pnpm doctor", ["doctor", "--json"]);
  const fastRes = await run("pnpm check --fast", ["check", "--fast", "--json"]);
  const fullRes = await run("pnpm check --full", ["check", "--full", "--json"]);
  const negRes = await runNegativeGuardrailCheck(PNPM_APP_DIR);
  const buildRes = await run("pnpm build", ["build", "--json"]);
  const skillsSyncRes = await run("pnpm skills sync", ["skills", "sync", "--json"]);
  const skillsRes = await run("pnpm skills status", ["skills", "status", "--json"]);
  const upgradeRes = await run("pnpm upgrade", ["upgrade", "--json"]);
  const replay = await runReplaySmoke(PNPM_APP_DIR);

  return {
    pm: "pnpm",
    scaffoldFiles: 10,
    timingsMs: {
      scaffold: scaffoldRes.durationMs,
      install: installRes.durationMs,
      doctor: doctorRes.durationMs,
      checkFast: fastRes.durationMs,
      checkFull: fullRes.durationMs,
      negativeCatch: negRes.durationMs,
      build: buildRes.durationMs,
      skillsSync: skillsSyncRes.durationMs,
      skillsStatus: skillsRes.durationMs,
      upgradePreview: upgradeRes.durationMs,
      replay: replay.durationMs,
    },
    replayHash: replay.hash,
  };
}

async function runNpmSmoke(createBin: string, tarballPath: string) {
  const scaffoldRes = await scaffoldAndVerifyCount(
    createBin,
    RUN_DIR,
    NPM_APP_DIR,
    "my-npm-app",
    "npm",
    9,
  );
  await patchTarballDependency(NPM_APP_DIR, tarballPath);
  const installRes = await execCapture("npm", ["install"], NPM_APP_DIR);
  if (installRes.exitCode !== 0) {
    throw new Error(`npm install failed:\n${installRes.stderr}\n${installRes.stdout}`);
  }
  const run = (label: string, args: readonly string[]) =>
    runCliJsonOk("npx", ["greyboxed"], label, args, NPM_APP_DIR);
  const skillsRes = await run("npm skills sync", ["skills", "sync", "--json"]);
  const doctorRes = await run("npm doctor", ["doctor", "--json"]);
  const buildRes = await run("npm build", ["build", "--json"]);
  return {
    pm: "npm",
    scaffoldFiles: 9,
    timingsMs: {
      scaffold: scaffoldRes.durationMs,
      install: installRes.durationMs,
      skillsSync: skillsRes.durationMs,
      doctor: doctorRes.durationMs,
      build: buildRes.durationMs,
    },
  };
}

async function runBunSmoke(createBin: string, tarballPath: string) {
  const scaffoldRes = await scaffoldAndVerifyCount(
    createBin,
    RUN_DIR,
    BUN_APP_DIR,
    "my-bun-app",
    "bun",
    9,
  );
  await patchTarballDependency(BUN_APP_DIR, tarballPath);
  const installRes = await execCapture("bun", ["install"], BUN_APP_DIR);
  if (installRes.exitCode !== 0) {
    throw new Error(`bun install failed:\n${installRes.stderr}\n${installRes.stdout}`);
  }
  const run = (label: string, args: readonly string[]) =>
    runCliJsonOk("bunx", ["greyboxed"], label, args, BUN_APP_DIR);
  const skillsRes = await run("bun skills sync", ["skills", "sync", "--json"]);
  const doctorRes = await run("bun doctor", ["doctor", "--json"]);
  return {
    pm: "bun",
    scaffoldFiles: 9,
    timingsMs: {
      scaffold: scaffoldRes.durationMs,
      install: installRes.durationMs,
      skillsSync: skillsRes.durationMs,
      doctor: doctorRes.durationMs,
    },
  };
}

async function main(): Promise<void> {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  await cleanTmpDirs();
  await mkdir(PACK_DIR, { recursive: true });
  await mkdir(RUN_DIR, { recursive: true });
  try {
    const frameworkPack = await packFrameworkPrototype(PACK_DIR);
    const createPack = await packCreateGreyboxed(PACK_DIR);
    const frameworkCheck = await verifyTarball(
      frameworkPack,
      "sebkas-greyboxed",
      INSPECT_DIR,
      repoRoot,
    );
    const createCheck = await verifyTarball(
      createPack,
      "sebkas-create-greyboxed",
      INSPECT_DIR,
      repoRoot,
    );
    const createBin = path.join(
      INSPECT_DIR,
      "sebkas-create-greyboxed",
      "package",
      "dist",
      "index.js",
    );
    const pnpmResult = await runPnpmE2e(createBin, frameworkPack.tarballPath);
    const npmResult = await runNpmSmoke(createBin, frameworkPack.tarballPath);
    const bunResult = await runBunSmoke(createBin, frameworkPack.tarballPath);

    process.stdout.write(
      `${JSON.stringify(
        {
          ok: true,
          tarballs: {
            "@sebkas/greyboxed": {
              tarballKb: Number((frameworkPack.tarballBytes / 1024).toFixed(1)),
              unpackedKb: Number((frameworkPack.unpackedBytes / 1024).toFixed(1)),
              fileCount: frameworkPack.fileCount,
              rewrittenDtsFiles: frameworkPack.rewrittenDtsFiles,
              ...frameworkCheck,
            },
            "@sebkas/create-greyboxed": {
              tarballKb: Number((createPack.tarballBytes / 1024).toFixed(1)),
              unpackedKb: Number((createPack.unpackedBytes / 1024).toFixed(1)),
              fileCount: createPack.fileCount,
              ...createCheck,
            },
          },
          e2e: { pnpm: pnpmResult, npm: npmResult, bun: bunResult },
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
