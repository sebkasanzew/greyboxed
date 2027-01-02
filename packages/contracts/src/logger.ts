export interface LogSink {
  info(message: string, ...details: readonly unknown[]): void;
  warn(message: string, ...details: readonly unknown[]): void;
  error(message: string, ...details: readonly unknown[]): void;
}

export interface Logger {
  info(message: string, ...details: readonly unknown[]): void;
  warn(message: string, ...details: readonly unknown[]): void;
  error(message: string, ...details: readonly unknown[]): void;
}

export interface CreateLoggerOptions {
  readonly enabled: boolean;
  readonly namespace: string;
  readonly sink: LogSink;
}

/** Creates a namespaced {@link Logger} that gates `info`/`warn` on `options.enabled`. */
export function createLogger(options: CreateLoggerOptions): Logger {
  const prefix = `[${options.namespace}]`;

  return {
    info(message: string, ...details: readonly unknown[]): void {
      if (options.enabled) {
        options.sink.info(`${prefix} ${message}`, ...details);
      }
    },
    warn(message: string, ...details: readonly unknown[]): void {
      if (options.enabled) {
        options.sink.warn(`${prefix} ${message}`, ...details);
      }
    },
    error(message: string, ...details: readonly unknown[]): void {
      options.sink.error(`${prefix} ${message}`, ...details);
    },
  };
}
