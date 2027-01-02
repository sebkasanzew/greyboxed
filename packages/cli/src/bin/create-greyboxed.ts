#!/usr/bin/env node
import { runCreateCli } from "../core/dispatch.ts";

const exitCode = await runCreateCli(process.argv.slice(2), {
  stdout: process.stdout,
  stderr: process.stderr,
  env: process.env,
  cwd: process.cwd(),
  isTTY: process.stdout.isTTY,
});

process.exitCode = exitCode;
