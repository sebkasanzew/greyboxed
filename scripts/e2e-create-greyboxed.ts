import { mkdir, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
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

interface E2eDirs {
  readonly root: string;
  readonly pack: string;
  readonly run: string;
  readonly inspect: string;
  readonly pnpmApp: string;
  readonly npmApp: string;
  readonly bunApp: string;
}

async function createE2eDirs(): Promise<E2eDirs> {
  const root = await mkdtemp(path.join(os.tmpdir(), "greyboxed-e2e-"));
  return {
    root,
    pack: path.join(root, "pack"),
    run: path.join(root, "run"),
    inspect: path.join(root, "inspect"),
    pnpmApp: path.join(root, "app-pnpm"),
    npmApp: path.join(root, "app-npm"),
    bunApp: path.join(root, "app-bun"),
  };
}

async function runPnpmE2e(createBin: string, tarballPath: string, dirs: E2eDirs) {
  const scaffoldRes = await scaffoldAndVerifyCount(
    createBin,
    dirs.run,
    dirs.pnpmApp,
    "my-3d-app",
    "pnpm",
    10,
  );
  await patchTarballDependency(dirs.pnpmApp, tarballPath);
  const installRes = await execCapture(
    "pnpm",
    ["install", "--ignore-workspace", "--allow-build=@ast-grep/cli"],
    dirs.pnpmApp,
  );
  if (installRes.exitCode !== 0) {
    throw new Error(`pnpm install failed:\n${installRes.stderr}\n${installRes.stdout}`);
  }
  const run = (label: string, args: readonly string[]) =>
    runCliJsonOk("pnpm", ["exec", "greyboxed"], label, args, dirs.pnpmApp);
  const doctorRes = await run("pnpm doctor", ["doctor", "--json"]);
  const gbDoctorRes = await runCliJsonOk(
    "pnpm",
    ["exec", "gb"],
    "pnpm gb doctor",
    ["doctor", "--json"],
    dirs.pnpmApp,
  );
  const fastRes = await run("pnpm check --fast", ["check", "--fast", "--json"]);
  const fullRes = await run("pnpm check --full", ["check", "--full", "--json"]);
  const negRes = await runNegativeGuardrailCheck(dirs.pnpmApp);
  const buildRes = await run("pnpm build", ["build", "--json"]);
  const skillsSyncRes = await run("pnpm skills sync", ["skills", "sync", "--json"]);
  const skillsRes = await run("pnpm skills status", ["skills", "status", "--json"]);
  const upgradeRes = await run("pnpm upgrade", ["upgrade", "--json"]);
  const replay = await runReplaySmoke(dirs.pnpmApp);

  return {
    pm: "pnpm",
    scaffoldFiles: 10,
    timingsMs: {
      scaffold: scaffoldRes.durationMs,
      install: installRes.durationMs,
      doctor: doctorRes.durationMs,
      gbDoctor: gbDoctorRes.durationMs,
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

async function runNpmSmoke(createBin: string, tarballPath: string, dirs: E2eDirs) {
  const scaffoldRes = await scaffoldAndVerifyCount(
    createBin,
    dirs.run,
    dirs.npmApp,
    "my-npm-app",
    "npm",
    9,
  );
  await patchTarballDependency(dirs.npmApp, tarballPath);
  const installRes = await execCapture("npm", ["install"], dirs.npmApp);
  if (installRes.exitCode !== 0) {
    throw new Error(`npm install failed:\n${installRes.stderr}\n${installRes.stdout}`);
  }
  const run = (label: string, args: readonly string[]) =>
    runCliJsonOk("npx", ["greyboxed"], label, args, dirs.npmApp);
  const skillsRes = await run("npm skills sync", ["skills", "sync", "--json"]);
  const doctorRes = await run("npm doctor", ["doctor", "--json"]);
  const gbVerRes = await runCliJsonOk(
    "npx",
    ["gb"],
    "npm gb --version",
    ["--version", "--json"],
    dirs.npmApp,
  );
  const buildRes = await run("npm build", ["build", "--json"]);
  return {
    pm: "npm",
    scaffoldFiles: 9,
    timingsMs: {
      scaffold: scaffoldRes.durationMs,
      install: installRes.durationMs,
      skillsSync: skillsRes.durationMs,
      doctor: doctorRes.durationMs,
      gbVersion: gbVerRes.durationMs,
      build: buildRes.durationMs,
    },
  };
}

async function runBunSmoke(createBin: string, tarballPath: string, dirs: E2eDirs) {
  const scaffoldRes = await scaffoldAndVerifyCount(
    createBin,
    dirs.run,
    dirs.bunApp,
    "my-bun-app",
    "bun",
    9,
  );
  await patchTarballDependency(dirs.bunApp, tarballPath);
  const installRes = await execCapture("bun", ["install"], dirs.bunApp);
  if (installRes.exitCode !== 0) {
    throw new Error(`bun install failed:\n${installRes.stderr}\n${installRes.stdout}`);
  }
  const run = (label: string, args: readonly string[]) =>
    runCliJsonOk("bunx", ["greyboxed"], label, args, dirs.bunApp);
  const skillsRes = await run("bun skills sync", ["skills", "sync", "--json"]);
  const doctorRes = await run("bun doctor", ["doctor", "--json"]);
  const gbVerRes = await runCliJsonOk(
    "bunx",
    ["gb"],
    "bun gb --version",
    ["--version", "--json"],
    dirs.bunApp,
  );
  return {
    pm: "bun",
    scaffoldFiles: 9,
    timingsMs: {
      scaffold: scaffoldRes.durationMs,
      install: installRes.durationMs,
      skillsSync: skillsRes.durationMs,
      doctor: doctorRes.durationMs,
      gbVersion: gbVerRes.durationMs,
    },
  };
}

async function main(): Promise<void> {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const dirs = await createE2eDirs();
  await mkdir(dirs.pack, { recursive: true });
  await mkdir(dirs.run, { recursive: true });
  try {
    const frameworkPack = await packFrameworkPrototype(dirs.pack);
    const createPack = await packCreateGreyboxed(dirs.pack);
    const frameworkCheck = await verifyTarball(
      frameworkPack,
      "sebkas-greyboxed",
      dirs.inspect,
      repoRoot,
    );
    const createCheck = await verifyTarball(
      createPack,
      "sebkas-create-greyboxed",
      dirs.inspect,
      repoRoot,
    );
    const createBin = path.join(
      dirs.inspect,
      "sebkas-create-greyboxed",
      "package",
      "dist",
      "index.js",
    );
    const pnpmResult = await runPnpmE2e(createBin, frameworkPack.tarballPath, dirs);
    const npmResult = await runNpmSmoke(createBin, frameworkPack.tarballPath, dirs);
    const bunResult = await runBunSmoke(createBin, frameworkPack.tarballPath, dirs);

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
    await rm(dirs.root, { recursive: true, force: true });
  }
}

await main();
