import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { formatKb, packPackageTarball, runExec } from "./lib/package-runner.ts";
import { resolvePublishablePackages, validatePackedManifest } from "./lib/packages.ts";

interface VerifyReport {
  readonly name: string;
  readonly version: string;
  readonly tarballKb: number;
  readonly unpackedKb: number;
  readonly manifestOk: boolean;
  readonly publintOk: boolean;
  readonly attwOk: boolean;
  readonly errors: readonly string[];
}

const repoRoot = path.resolve(import.meta.dirname, "..");
const jsonMode = process.argv.includes("--json");
const packages = resolvePublishablePackages(repoRoot);
const tempDir = mkdtempSync(path.join(os.tmpdir(), "greyboxed-ws4-verify-"));

const reports: VerifyReport[] = [];
let hasFailure = false;

try {
  const results = await Promise.all(
    packages.map(async (pkg): Promise<VerifyReport> => {
      const errors: string[] = [];
      const packed = await packPackageTarball(repoRoot, pkg, tempDir);

      const manifestCheck = validatePackedManifest(packed.manifest, pkg.name);
      if (!manifestCheck.ok) {
        errors.push(...manifestCheck.errors.map((err) => `manifest: ${err}`));
      }

      const [publintResult, attwResult] = await Promise.all([
        runExec("pnpm", ["exec", "publint", "run", packed.tarballPath, "--strict"], {
          cwd: repoRoot,
        }),
        runExec(
          "pnpm",
          ["exec", "attw", packed.tarballPath, "--profile", "esm-only", "--no-emoji"],
          {
            cwd: repoRoot,
          },
        ),
      ]);

      const publintOk = publintResult.code === 0;
      if (!publintOk) {
        errors.push(`publint:\n${publintResult.stdout}${publintResult.stderr}`.trim());
      }

      const attwOk = attwResult.code === 0;
      if (!attwOk) {
        errors.push(`attw:\n${attwResult.stdout}${attwResult.stderr}`.trim());
      }

      return {
        name: pkg.name,
        version: pkg.version,
        tarballKb: Number((packed.tarballBytes / 1024).toFixed(2)),
        unpackedKb: Number((packed.unpackedBytes / 1024).toFixed(2)),
        manifestOk: manifestCheck.ok,
        publintOk,
        attwOk,
        errors,
      };
    }),
  );

  for (const report of results) {
    reports.push(report);
    if (report.errors.length > 0) {
      hasFailure = true;
    }
    if (!jsonMode) {
      const status = report.errors.length === 0 ? "PASS" : "FAIL";
      process.stdout.write(
        `  [${status}] ${report.name}@${report.version}  tarball=${formatKb(report.tarballKb * 1024)}  unpacked=${formatKb(report.unpackedKb * 1024)}  manifest=${report.manifestOk ? "ok" : "fail"}  publint=${report.publintOk ? "ok" : "fail"}  attw=${report.attwOk ? "ok" : "fail"}\n`,
      );
      for (const err of report.errors) {
        process.stderr.write(`    ${err}\n`);
      }
    }
  }
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}

if (jsonMode) {
  process.stdout.write(`${JSON.stringify({ ok: !hasFailure, packages: reports }, null, 2)}\n`);
} else if (!hasFailure) {
  process.stdout.write(
    `packages:verify: ${reports.length} packages passed manifest + publint + attw\n`,
  );
}

if (hasFailure) {
  process.exitCode = 1;
}
