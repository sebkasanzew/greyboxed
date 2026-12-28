import { readFileSync } from "node:fs";

const messageFile = process.argv[2];
if (!messageFile) {
  process.stderr.write("check-commit-msg: missing commit message file path\n");
  process.exit(1);
}

const firstLine = readFileSync(messageFile, "utf8").split(/\r?\n/)[0]?.trim() ?? "";

if (firstLine.startsWith("Merge ") || firstLine.startsWith("Revert ")) {
  process.exit(0);
}

const CONVENTIONAL =
  /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-z0-9._/-]+\))?!?: .{1,100}$/;

if (!CONVENTIONAL.test(firstLine)) {
  process.stderr.write(
    `check-commit-msg: invalid Conventional Commit subject:\n  ${firstLine}\nExpected: <type>(<scope>)?: <description>\n`,
  );
  process.exit(1);
}
