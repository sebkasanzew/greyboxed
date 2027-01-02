import { Box, Text } from "ink";
import type { DiagnosticEvent, StepStatus, SummaryEvent } from "../core/events.ts";

export interface StepViewModel {
  readonly id: string;
  readonly label: string;
  readonly status: StepStatus | "running";
  readonly detail?: string;
  readonly remediation?: string;
}

export interface CliDashboardProps {
  readonly command: string;
  readonly steps: readonly StepViewModel[];
  readonly diagnostics: readonly DiagnosticEvent[];
  readonly summary: SummaryEvent | null;
}

const STATUS_BADGE: Record<
  StepStatus | "running",
  { readonly glyph: string; readonly color: string }
> = {
  running: { glyph: "…", color: "cyan" },
  ok: { glyph: "✓", color: "green" },
  warn: { glyph: "!", color: "yellow" },
  fail: { glyph: "✗", color: "red" },
  skip: { glyph: "○", color: "gray" },
};

export function CliDashboard({ command, steps, diagnostics, summary }: CliDashboardProps) {
  return (
    <Box flexDirection="column" paddingX={1} paddingY={0}>
      <Box borderStyle="round" borderColor="cyan" paddingX={1}>
        <Text bold color="cyan">
          greyboxed {command}
        </Text>
      </Box>

      {steps.map((step) => {
        const badge = STATUS_BADGE[step.status];
        return (
          <Box key={step.id} flexDirection="column" marginTop={0} paddingLeft={1}>
            <Text>
              <Text color={badge.color}>{badge.glyph}</Text>{" "}
              <Text bold={step.status === "fail"}>{step.label}</Text>
              {step.detail ? <Text dimColor> — {step.detail}</Text> : null}
            </Text>
            {step.remediation ? (
              <Box paddingLeft={2}>
                <Text color="yellow">↳ {step.remediation}</Text>
              </Box>
            ) : null}
          </Box>
        );
      })}

      {diagnostics.map((diag, idx) => (
        <Box key={`${diag.code}-${idx}`} flexDirection="column" paddingLeft={1} marginTop={0}>
          <Text
            color={
              diag.severity === "error" ? "red" : diag.severity === "warn" ? "yellow" : "white"
            }
          >
            {diag.message}
          </Text>
          {diag.remediation ? <Text dimColor>{diag.remediation}</Text> : null}
        </Box>
      ))}

      {summary ? (
        <Box
          marginTop={1}
          paddingX={1}
          borderStyle="single"
          borderColor={summary.ok ? "green" : "red"}
        >
          <Text color={summary.ok ? "green" : "red"} bold>
            {summary.ok ? "OK" : "FAILED"} (exit {summary.exitCode})
          </Text>
          <Text dimColor>
            {"  "}ok:{summary.counts.ok} warn:{summary.counts.warn} fail:{summary.counts.fail} skip:
            {summary.counts.skip} · {summary.durationMs}ms
          </Text>
        </Box>
      ) : null}
    </Box>
  );
}
