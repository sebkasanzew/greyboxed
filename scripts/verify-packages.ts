import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { verifyTarball } from "./lib/e2e-checks.ts";
import { CREATE_PACKAGE_NAME, UMBRELLA_PACKAGE_NAME } from "./lib/framework-pack-manifest.ts";
import { packCreateGreyboxed, packFrameworkPrototype } from "./pack-framework-prototype.ts";

const repoRoot = path.resolve(import.meta.dirname, "..");
const jsonMode = process.argv.includes("--json");
const tmpDir = await mkdtemp(path.join(os.tmpdir(), "greyboxed-verify-"));
const inspectDir = path.join(tmpDir, "inspect");

try {
  const frameworkPack = await packFrameworkPrototype(tmpDir);
  const createPack = await packCreateGreyboxed(tmpDir);

  const frameworkVerify = await verifyTarball(
    frameworkPack,
    "sebkas-greyboxed",
    inspectDir,
    repoRoot,
  );
  const createVerify = await verifyTarball(
    createPack,
    "sebkas-create-greyboxed",
    inspectDir,
    repoRoot,
  );

  const extractedUmbrella = path.join(inspectDir, "sebkas-greyboxed", "package");
  const requiredBundledPaths = [
    "skills",
    "docs",
    "docs/GLOSSARY.md",
    "docs/llms.txt",
    "rules",
    "presets",
  ];
  const missingBundled = requiredBundledPaths.filter(
    (rel) => !existsSync(path.join(extractedUmbrella, rel)),
  );
  if (missingBundled.length > 0) {
    throw new Error(
      `@sebkas/greyboxed tarball missing bundled paths: ${missingBundled.join(", ")}`,
    );
  }

  const report = {
    ok: true,
    packages: [
      {
        name: UMBRELLA_PACKAGE_NAME,
        tarballKb: Number((frameworkPack.tarballBytes / 1024).toFixed(1)),
        unpackedKb: Number((frameworkPack.unpackedBytes / 1024).toFixed(1)),
        fileCount: frameworkPack.fileCount,
        rewrittenDtsFiles: frameworkPack.rewrittenDtsFiles,
        bundledDocsAndSkills: true,
        ...frameworkVerify,
      },
      {
        name: CREATE_PACKAGE_NAME,
        tarballKb: Number((createPack.tarballBytes / 1024).toFixed(1)),
        unpackedKb: Number((createPack.unpackedBytes / 1024).toFixed(1)),
        fileCount: createPack.fileCount,
        ...createVerify,
      },
    ],
  };

  if (jsonMode) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    for (const pkg of report.packages) {
      process.stdout.write(
        `  [PASS] ${pkg.name}  tarball=${pkg.tarballKb} KB  unpacked=${pkg.unpackedKb} KB  publint=${pkg.publint}  attw=${pkg.attw}\n`,
      );
    }
    process.stdout.write(
      "packages:verify: 2 packages passed manifest + publint + attw + bundled skills/docs\n",
    );
  }
} finally {
  await rm(tmpDir, { recursive: true, force: true });
}
