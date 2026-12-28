import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

const projects = ["tsconfig.json"];
for (const name of readdirSync("packages")) {
  for (const file of ["tsconfig.json", "tsconfig.worker.json"]) {
    const candidate = path.join("packages", name, file);
    if (existsSync(candidate)) {
      projects.push(candidate);
    }
  }
}

interface CheckResult {
  readonly project: string;
  readonly code: number | null;
  readonly output: string;
}

function check(project: string): Promise<CheckResult> {
  return new Promise((resolve) => {
    const child = spawn("tsc", ["-p", project, "--noEmit", "--pretty", "false"], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      output += chunk.toString("utf8");
    });
    child.on("close", (code) => resolve({ project, code, output }));
  });
}

const results = await Promise.all(projects.map(check));
const failed = results.filter((result) => result.code !== 0);
for (const result of failed) {
  process.stderr.write(`typecheck: FAIL ${result.project}\n${result.output}`);
}
if (failed.length > 0) {
  process.exitCode = 1;
} else {
  process.stdout.write(`typecheck: ${results.length} projects ok\n`);
}
