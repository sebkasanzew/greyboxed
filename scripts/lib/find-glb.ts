import type { Dirent } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";

function isMissingDir(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "ENOENT");
}

async function readEntries(dir: string): Promise<Dirent[]> {
  try {
    return await readdir(dir, { withFileTypes: true });
  } catch (error: unknown) {
    if (isMissingDir(error)) {
      return [];
    }
    throw error;
  }
}

export async function findFilesByExtension(dir: string, extension: string): Promise<string[]> {
  const lowerExt = extension.toLowerCase();
  const entries = await readEntries(dir);
  const nested = await Promise.all(
    entries.map(async (entry): Promise<string[]> => {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        return findFilesByExtension(fullPath, lowerExt);
      }
      return entry.isFile() && entry.name.toLowerCase().endsWith(lowerExt) ? [fullPath] : [];
    }),
  );
  return nested.flat().toSorted();
}

export function findGlbFiles(dir: string): Promise<string[]> {
  return findFilesByExtension(dir, ".glb");
}
