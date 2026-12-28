import { readdir, stat } from "node:fs/promises";
import path from "node:path";

const ASSETS_DIR = path.resolve("packages/app/dist/assets");

const BUDGETS_KB = [
  { name: "rapier-runtime", match: /^(local-bridge|simulation\.worker)-.*\.js$/, maxKb: 5500 },
  { name: "three-engine", match: /^three\..*\.js$/, maxKb: 800 },
  { name: "app-chunk", match: /\.js$/, maxKb: 500 },
];

function checkChunk({ filename, sizeKb }) {
  const budget = BUDGETS_KB.find((entry) => entry.match.test(filename));
  if (budget && sizeKb > budget.maxKb) {
    process.stderr.write(
      `bundle-budget: FAIL ${filename} is ${sizeKb.toFixed(1)} kB (limit ${budget.maxKb} kB for ${budget.name})\n`,
    );
    return false;
  }
  return true;
}

async function main() {
  const jsFiles = (await readdir(ASSETS_DIR)).filter((name) => name.endsWith(".js")).toSorted();
  if (jsFiles.length === 0) {
    throw new Error(`No built JS chunks found in ${ASSETS_DIR}`);
  }

  const sizes = await Promise.all(
    jsFiles.map(async (filename) => ({
      filename,
      sizeKb: (await stat(path.join(ASSETS_DIR, filename))).size / 1024,
    })),
  );

  if (sizes.some((entry) => !checkChunk(entry))) {
    process.exitCode = 1;
    return;
  }

  process.stdout.write(`bundle-budget: ${jsFiles.length} JS chunks within budget\n`);
}

await main();
