import { existsSync } from "node:fs";
import path from "node:path";

export function isThinConsumerApp(cwd: string): boolean {
  return (
    existsSync(path.join(cwd, "greyboxed.config.ts")) &&
    !existsSync(path.join(cwd, "packages", "app"))
  );
}
