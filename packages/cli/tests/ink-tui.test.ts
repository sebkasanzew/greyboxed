import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { createInkSink } from "../src/tui/ink-sink.tsx";

class MockTtyStream extends Writable {
  public readonly isTTY = true;
  public readonly columns = 100;
  public readonly rows = 30;
  public output = "";

  override _write(
    chunk: Buffer | string,
    _encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ): void {
    this.output += typeof chunk === "string" ? chunk : chunk.toString("utf8");
    callback();
  }
}

describe("createInkSink", () => {
  it("renders step progress, remediation hints, and summary through Ink", async () => {
    const stream = new MockTtyStream();
    const sink = createInkSink({ command: "doctor", stdout: stream });

    sink.emit({
      type: "step:start",
      id: "runtime.node",
      label: "Node runtime",
      timestampMs: 1,
    });
    sink.emit({
      type: "step:done",
      id: "runtime.node",
      status: "ok",
      durationMs: 2,
      detail: "v26.13.1 (>=24)",
      timestampMs: 3,
    });
    sink.emit({
      type: "step:done",
      id: "deps.alignment",
      status: "fail",
      durationMs: 4,
      detail: "three found in @greyboxed/app",
      remediation: "Keep three inside @greyboxed/render-three only",
      timestampMs: 7,
    });
    sink.emit({
      type: "summary",
      command: "doctor",
      ok: false,
      exitCode: 1,
      durationMs: 10,
      counts: { ok: 1, warn: 0, fail: 1, skip: 0 },
      timestampMs: 10,
    });

    await sink.finish();

    expect(stream.output).toContain("greyboxed doctor");
    expect(stream.output).toContain("Node runtime");
    expect(stream.output).toContain("three found in @greyboxed/app");
    expect(stream.output).toContain("Keep three inside @greyboxed/render-three only");
  });
});
