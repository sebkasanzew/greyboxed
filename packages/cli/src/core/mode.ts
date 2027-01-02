export type CliMode = "human" | "json";
export type CliFormat = "tui" | "json" | "ndjson";

export interface OutputModeSelection {
  readonly mode: CliMode;
  readonly format: CliFormat;
}

export interface DetectOutputModeInput {
  readonly argv: readonly string[];
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly isTTY: boolean;
}

export function hasAnsiEscape(text: string): boolean {
  for (let i = 0; i < text.length - 1; i += 1) {
    if (text.charCodeAt(i) === 27 && text.charCodeAt(i + 1) === 91) {
      return true;
    }
  }
  return false;
}

export function detectOutputMode(input: DetectOutputModeInput): OutputModeSelection {
  if (input.argv.includes("--ndjson")) {
    return { mode: "json", format: "ndjson" };
  }
  if (input.argv.includes("--json")) {
    return { mode: "json", format: "json" };
  }
  if (input.argv.includes("--human") || input.argv.includes("--tty")) {
    return { mode: "human", format: "tui" };
  }
  const ci = input.env["CI"];
  const isCi = ci === "true" || ci === "1";
  if (!input.isTTY || isCi) {
    return { mode: "json", format: "json" };
  }
  return { mode: "human", format: "tui" };
}
