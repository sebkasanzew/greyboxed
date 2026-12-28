import { readdir } from "node:fs/promises";
import path from "node:path";

function isMissingDir(error) {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "ENOENT");
}

async function readEntries(dir) {
  try {
    return await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (isMissingDir(error)) {
      return [];
    }
    throw error;
  }
}

export async function findGlbFiles(dir) {
  const entries = await readEntries(dir);
  const nested = await Promise.all(
    entries.map((entry) => {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        return findGlbFiles(fullPath);
      }
      return entry.isFile() && entry.name.toLowerCase().endsWith(".glb") ? [fullPath] : [];
    }),
  );
  return nested.flat();
}
