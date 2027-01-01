export function normalizeConcurrency(concurrency: number): number {
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError(`concurrency must be a positive integer, received ${concurrency}`);
  }
  return concurrency;
}

export async function runWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const limit = normalizeConcurrency(concurrency);
  if (items.length === 0) {
    return [];
  }

  const entries = items.map((item, index) => ({ item, index }));
  const results: R[] = [];
  let nextEntryIndex = 0;
  let hasFailure = false;
  let firstError: unknown;

  const recordFailure = (err: unknown): void => {
    if (!hasFailure) {
      hasFailure = true;
      firstError = err;
    }
  };

  const runNext = (): Promise<void> => {
    if (hasFailure) {
      return Promise.resolve();
    }
    const entry = entries[nextEntryIndex];
    if (!entry) {
      return Promise.resolve();
    }
    nextEntryIndex += 1;

    let task: Promise<R>;
    try {
      task = worker(entry.item, entry.index);
    } catch (err) {
      recordFailure(err);
      return Promise.resolve();
    }

    return task.then(
      (value) => {
        results[entry.index] = value;
        return runNext();
      },
      (err: unknown) => {
        recordFailure(err);
      },
    );
  };

  const runnerCount = Math.min(limit, entries.length);
  await Promise.all(Array.from({ length: runnerCount }, runNext));
  if (hasFailure) {
    throw firstError;
  }
  return results;
}
