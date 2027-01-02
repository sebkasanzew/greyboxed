import { cp, mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

async function listMarkdownFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
    .map((entry) =>
      path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"),
    )
    .toSorted();
}

export async function stageDocsAndSkills(
  repoRoot: string,
  stageDir: string,
  version: string,
): Promise<void> {
  await cp(path.join(repoRoot, ".agents", "skills"), path.join(stageDir, "skills"), {
    recursive: true,
  });
  const docsDest = path.join(stageDir, "docs");
  await cp(path.join(repoRoot, "docs"), docsDest, { recursive: true });
  await cp(path.join(repoRoot, "GLOSSARY.md"), path.join(docsDest, "GLOSSARY.md"));

  const mdFiles = await listMarkdownFiles(docsDest);
  const llmsLines = [
    `# @sebkas/greyboxed v${version} Documentation Index`,
    "",
    "Deterministic Web 3D framework docs bundled directly inside node_modules/@sebkas/greyboxed/docs/.",
    "",
    ...mdFiles.map((rel) => `- [${rel}](./${rel})`),
    "",
  ];
  await writeFile(path.join(docsDest, "llms.txt"), llmsLines.join("\n"), "utf8");
}

export async function stageCssExports(repoRoot: string, stageDir: string): Promise<void> {
  const cssDir = path.join(stageDir, "dist/css");
  await mkdir(cssDir, { recursive: true });
  await Promise.all([
    cp(
      path.join(repoRoot, "packages/ui/src/select-control.css"),
      path.join(cssDir, "select-control.css"),
    ),
    cp(
      path.join(repoRoot, "packages/runtime/src/touch-controls.css"),
      path.join(cssDir, "touch-controls.css"),
    ),
    cp(
      path.join(repoRoot, "packages/workbench/src/dev-workbench/tokens.css"),
      path.join(cssDir, "tokens.css"),
    ),
  ]);
  const distAssets = path.join(stageDir, "dist/assets");
  const assetFiles = await readdir(distAssets);
  const workbenchCssName = assetFiles.find((f) => /^workbench-.*\.css$/.test(f));
  if (workbenchCssName === undefined) {
    throw new Error(
      `Missing expected workbench-*.css bundle in ${distAssets} (required for ./workbench/workbench.css export).`,
    );
  }
  await cp(path.join(distAssets, workbenchCssName), path.join(cssDir, "workbench.css"));
}
