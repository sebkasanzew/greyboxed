#!/usr/bin/env node
import { realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCreateCli } from "@greyboxed/cli";

export { runCreateCli };

function isDirectExecution(): boolean {
  const entryArg = process.argv[1];
  if (entryArg === undefined) return false;
  try {
    return realpathSync(path.resolve(entryArg)) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

async function runFromProcess(): Promise<void> {
  const { argv, env, isTTY, stdout, stderr } = {
    argv: process.argv.slice(2),
    env: process.env,
    isTTY: process.stdout.isTTY,
    stdout: process.stdout,
    stderr: process.stderr,
  };
  process.exitCode = await runCreateCli(argv, { stdout, stderr, env, cwd: process.cwd(), isTTY });
}

if (isDirectExecution()) {
  await runFromProcess();
}
