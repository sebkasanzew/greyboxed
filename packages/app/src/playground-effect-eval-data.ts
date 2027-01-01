export type EvalTabId = "overview" | "matrix" | "code" | "verdict";

interface ArmSummary {
  readonly id: string;
  readonly label: string;
  readonly task: "task1" | "task2";
  readonly arm: "control" | "effect";
  readonly passed: number;
  readonly total: number;
  readonly tsErrors: number;
  readonly oxlintErrors: number;
  readonly biomeErrors: number;
  readonly loc: number;
  readonly unhandledRejections: number;
  readonly summary: string;
}

export interface BarMetric {
  readonly label: string;
  readonly value: number;
  readonly display: string;
  readonly color: string;
}

interface PackageVerdict {
  readonly pkg: string;
  readonly verdict: "Do Not Adopt" | "Defer";
  readonly rationale: string;
}

export const ARM_SUMMARIES: readonly ArmSummary[] = [
  {
    id: "1a-control",
    label: "1A Control (Zod)",
    task: "task1",
    arm: "control",
    passed: 11,
    total: 12,
    tsErrors: 0,
    oxlintErrors: 7,
    biomeErrors: 2,
    loc: 269,
    unhandledRejections: 0,
    summary: "Only missed #6 (checked abortController instead of attemptController on timeout).",
  },
  {
    id: "1b-effect",
    label: "1B Effect v4",
    task: "task1",
    arm: "effect",
    passed: 0,
    total: 12,
    tsErrors: 3,
    oxlintErrors: 2,
    biomeErrors: 3,
    loc: 317,
    unhandledRejections: 0,
    summary:
      "Parse error: raw `await` inside Effect.gen (L253, L274); skipped acquireRelease/retry.",
  },
  {
    id: "2a-control",
    label: "2A Control (Zod)",
    task: "task2",
    arm: "control",
    passed: 5,
    total: 10,
    tsErrors: 1,
    oxlintErrors: 0,
    biomeErrors: 2,
    loc: 171,
    unhandledRejections: 1,
    summary:
      "4 fails from `parseResult.value` typo (TS2339); #6 missed abort race in exportReplay.",
  },
  {
    id: "2b-effect",
    label: "2B Effect v4",
    task: "task2",
    arm: "effect",
    passed: 3,
    total: 10,
    tsErrors: 15,
    oxlintErrors: 13,
    biomeErrors: 2,
    loc: 206,
    unhandledRejections: 3,
    summary:
      "Hallucinated 7 removed v3 / invented APIs (catchAllCause, catchAll, currentFiber, etc.).",
  },
];

export const BUNDLE_BARS: readonly BarMetric[] = [
  {
    label: "effect@4.2.3 core (gzip)",
    value: 17.69,
    display: "17.69 kB gzip (62.99 kB raw)",
    color: "#fbbf24",
  },
  {
    label: "level-*.js existing Zod (gzip)",
    value: 24.94,
    display: "24.94 kB gzip (88.72 kB raw)",
    color: "#38bdf8",
  },
  {
    label: "zod@4.6.7 manifest probe (gzip)",
    value: 26.17,
    display: "26.17 kB gzip (109.89 kB raw)",
    color: "#34d399",
  },
  {
    label: "effect@4.2.3 + Schema (gzip)",
    value: 31.04,
    display: "31.04 kB gzip (113.04 kB raw)",
    color: "#f87171",
  },
];

export const PERF_LATENCY_BARS: readonly BarMetric[] = [
  { label: "Pure Sync Baseline", value: 0.0152, display: "0.0152 µs (1.00×)", color: "#34d399" },
  { label: "Effect Direct Sync", value: 0.3083, display: "0.3083 µs (20.28×)", color: "#fbbf24" },
  { label: "Effect.gen (1 step)", value: 0.8008, display: "0.8008 µs (52.68×)", color: "#f97316" },
  { label: "Effect.gen (2 steps)", value: 0.8833, display: "0.8833 µs (58.11×)", color: "#f87171" },
];

export const PERF_HEAP_BARS: readonly BarMetric[] = [
  { label: "Pure Sync Baseline", value: 8.6, display: "8.60 MB (1.00×)", color: "#34d399" },
  { label: "Effect Direct Sync", value: 19.39, display: "19.39 MB (2.26×)", color: "#fbbf24" },
  { label: "Effect.gen (1 step)", value: 42.21, display: "42.21 MB (4.91×)", color: "#f97316" },
  { label: "Effect.gen (2 steps)", value: 56.44, display: "56.44 MB (6.56×)", color: "#f87171" },
];

export const PASS_RATE_BARS: readonly BarMetric[] = [
  { label: "1A Control (Task 1)", value: 91.7, display: "11 / 12 (91.7%)", color: "#34d399" },
  { label: "1B Effect v4 (Task 1)", value: 0, display: "0 / 12 (0.0%)", color: "#f87171" },
  { label: "2A Control (Task 2)", value: 50, display: "5 / 10 (50.0%)", color: "#38bdf8" },
  { label: "2B Effect v4 (Task 2)", value: 30, display: "3 / 10 (30.0%)", color: "#f97316" },
];

export const PACKAGE_VERDICTS: readonly PackageVerdict[] = [
  {
    pkg: "@greyboxed/contracts",
    verdict: "Do Not Adopt",
    rationale: "Pure types and Zod schemas; Effect Schema adds +50.05 kB raw (+13.35 kB gzip).",
  },
  {
    pkg: "@greyboxed/sim",
    verdict: "Do Not Adopt",
    rationale: "60 Hz loop; Effect adds 20.28×–58.11× CPU latency and 2.26×–6.56× heap churn.",
  },
  {
    pkg: "@greyboxed/render-three",
    verdict: "Do Not Adopt",
    rationale: "Frame-bound WebGPU/WebGL2 rendering behind RenderViewPort; no fibers needed.",
  },
  {
    pkg: "@greyboxed/app",
    verdict: "Do Not Adopt",
    rationale: "Uses AbortController + Zod + @ui-sdk; keeps index.html at 0.00 kB delta.",
  },
  {
    pkg: "scripts/",
    verdict: "Defer",
    rationale:
      "Keep plain Node/TS today; revisit only for complex retry/concurrency CLI pipelines.",
  },
];
