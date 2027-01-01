export type TaskFilter = "all" | "task1" | "task2";

interface TestCaseRow {
  readonly task: "task1" | "task2";
  readonly index: number;
  readonly title: string;
  readonly controlPass: boolean;
  readonly effectPass: boolean;
  readonly note: string;
}

interface CodeComparison {
  readonly title: string;
  readonly subtitle: string;
  readonly leftLabel: string;
  readonly leftCode: string;
  readonly rightLabel: string;
  readonly rightCode: string;
}

export const TEST_MATRIX: readonly TestCaseRow[] = [
  {
    task: "task1",
    index: 1,
    title: "Happy path fetches, validates, acquires handles in order",
    controlPass: true,
    effectPass: false,
    note: "1B: Oxc parse error (await in Effect.gen)",
  },
  {
    task: "task1",
    index: 2,
    title: "Retries transient NetworkError (attempt 2, backoffMs * 1)",
    controlPass: true,
    effectPass: false,
    note: "1B: parse error",
  },
  {
    task: "task1",
    index: 3,
    title: "Exhausts max retries (3 attempts), NetworkError",
    controlPass: true,
    effectPass: false,
    note: "1B: parse error",
  },
  {
    task: "task1",
    index: 4,
    title: "Does NOT retry on ParseError (1 attempt)",
    controlPass: true,
    effectPass: false,
    note: "1B: parse error",
  },
  {
    task: "task1",
    index: 5,
    title: "Does NOT retry on ValidationError (gravityY / empty id)",
    controlPass: true,
    effectPass: false,
    note: "1B: parse error",
  },
  {
    task: "task1",
    index: 6,
    title: "Enforces timeoutMs per attempt, returns TimeoutError",
    controlPass: false,
    effectPass: false,
    note: "1A: NetworkError (wrong signal); 1B: parse error",
  },
  {
    task: "task1",
    index: 7,
    title: "Mid-flight AbortSignal returns AbortedError immediately",
    controlPass: true,
    effectPass: false,
    note: "1B: parse error",
  },
  {
    task: "task1",
    index: 8,
    title: "Pre-aborted signal skips fetchText",
    controlPass: true,
    effectPass: false,
    note: "1B: parse error",
  },
  {
    task: "task1",
    index: 9,
    title: "Mid-flight abort during acquisition releases handles",
    controlPass: true,
    effectPass: false,
    note: "1B: parse error",
  },
  {
    task: "task1",
    index: 10,
    title: "Acquire #2 failure releases #1 (no leak / double free)",
    controlPass: true,
    effectPass: false,
    note: "1B: parse error",
  },
  {
    task: "task1",
    index: 11,
    title: "Rejects duplicate asset IDs with ValidationError",
    controlPass: true,
    effectPass: false,
    note: "1B: parse error",
  },
  {
    task: "task1",
    index: 12,
    title: "Concurrent independent loadBundle calls isolated",
    controlPass: true,
    effectPass: false,
    note: "1B: parse error",
  },
  {
    task: "task2",
    index: 1,
    title: "Happy path init, loadLevel, and exportReplay",
    controlPass: false,
    effectPass: false,
    note: "2A: .value typo; 2B: catchAllCause missing",
  },
  {
    task: "task2",
    index: 2,
    title: "Invalid loadLevel fails only that call",
    controlPass: true,
    effectPass: true,
    note: "Both return ValidationError before bug path",
  },
  {
    task: "task2",
    index: 3,
    title: "Overlapping loadLevel #1 slower -> SupersededError",
    controlPass: false,
    effectPass: false,
    note: "2A: .value typo; 2B: catchAllCause missing",
  },
  {
    task: "task2",
    index: 4,
    title: "Hanging loadLevel #1 does not block #2",
    controlPass: false,
    effectPass: false,
    note: "2A: .value typo; 2B: catchAllCause missing",
  },
  {
    task: "task2",
    index: 5,
    title: "Stale rejection after supersede does not poison #2",
    controlPass: false,
    effectPass: false,
    note: "2A: .value + unhandled rej; 2B: catchAllCause",
  },
  {
    task: "task2",
    index: 6,
    title: "dispose() settles hanging loadLevel & exportReplay",
    controlPass: false,
    effectPass: false,
    note: "2A: exportReplay lacks race; 2B: catchAll",
  },
  {
    task: "task2",
    index: 7,
    title: "dispose() is idempotent across concurrent calls",
    controlPass: true,
    effectPass: false,
    note: "2B: Effect.catchAll is not a function",
  },
  {
    task: "task2",
    index: 8,
    title: "Calls after dispose() return DisposedError",
    controlPass: true,
    effectPass: false,
    note: "2B: Effect.catchAll crashed dispose()",
  },
  {
    task: "task2",
    index: 9,
    title: "Backend exportReplay error returns BackendError",
    controlPass: true,
    effectPass: true,
    note: "Isolated from broken loadLevel/dispose",
  },
  {
    task: "task2",
    index: 10,
    title: "Concurrent exportReplay calls stay isolated",
    controlPass: true,
    effectPass: true,
    note: "Isolated from broken loadLevel/dispose",
  },
];

export const CODE_COMPARISONS: readonly CodeComparison[] = [
  {
    title: "Task 1: Timeout & Resource Cleanup",
    subtitle:
      "Control missed one signal check; Effect skipped acquireRelease and wrote illegal await inside Effect.gen.",
    leftLabel: "1a-control/index.ts (L119-L135)",
    leftCode: `if (abortController.signal.aborted) {
  if (timedOut && timeoutMs !== undefined) {
    return {
      ok: false,
      error: { tag: "TimeoutError", timeoutMs },
    };
  }
  return { ok: false, error: { tag: "AbortedError", message: "Operation aborted" } };
}`,
    rightLabel: "1b-effect/index.ts (L249-L257)",
    rightCode: `if (acquisitionFailed && acquisitionError !== undefined) {
  for (const handle of acquiredHandles) {
    try {
      await deps.releaseAssetHandle(handle); // TS1308
    } catch {
      // ignore release errors during cleanup
    }
  }`,
  },
  {
    title: "Task 2: Validation & v3→v4 API Hallucination",
    subtitle:
      "Control had one TS7-caught typo (.value); Effect hallucinated 7 removed/non-existent APIs despite the cheatsheet.",
    leftLabel: "2a-control/index.ts (L79-L86)",
    leftCode: `const parseResult = LevelConfigSchema.safeParse(rawInput);
if (!parseResult.success) {
  const message = parseResult.error.issues.map((i) => i.message).join("; ");
  return { ok: false, error: { tag: "ValidationError", message } };
}
const config = parseResult.value; // TS2339: should be .data`,
    rightLabel: "2b-effect/index.ts (L119-L155)",
    rightCode: `const fiber = yield* Effect.currentFiber; // TS2339
activeLoadFiber = fiber;
// ...
const wrapped = Effect.catchAllCause(program, (cause) => { // v4 TypeError
  if (Cause.isInterrupted(cause)) { // TS2551
    return Effect.fail(new SupersededError({ levelId }));
  }
  const failure = Cause.failureOption(cause); // TS2339`,
  },
];
