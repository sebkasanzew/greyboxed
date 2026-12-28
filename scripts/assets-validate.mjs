import { readFile } from "node:fs/promises";
import path from "node:path";
import { validateBytes } from "gltf-validator";
import { findGlbFiles } from "./lib/find-glb.mjs";

const ASSETS_DIR = path.resolve("packages/app/public/assets");

function printIssues(relativePath, issues) {
  process.stderr.write(
    `assets:validate: FAIL ${relativePath} (errors=${issues.numErrors}, warnings=${issues.numWarnings})\n`,
  );
  for (const message of issues.messages.filter((item) => item.severity <= 1)) {
    process.stderr.write(`  [${message.code}] ${message.message} (${message.pointer ?? "/"})\n`);
  }
}

async function validateFile(filePath) {
  const bytes = new Uint8Array(await readFile(filePath));
  const report = await validateBytes(bytes);
  const { numErrors, numWarnings } = report.issues;
  if (numErrors > 0 || numWarnings > 0) {
    printIssues(path.relative(ASSETS_DIR, filePath), report.issues);
    return false;
  }
  return true;
}

async function main() {
  const files = await findGlbFiles(ASSETS_DIR);
  if (files.length === 0) {
    process.stdout.write("assets:validate: 0 .glb files in packages/app/public/assets/ (ok)\n");
    return;
  }

  const results = await Promise.all(files.map((filePath) => validateFile(filePath)));
  if (results.some((ok) => !ok)) {
    process.exitCode = 1;
    return;
  }

  process.stdout.write(`assets:validate: validated ${files.length} file(s) (ok)\n`);
}

await main();
