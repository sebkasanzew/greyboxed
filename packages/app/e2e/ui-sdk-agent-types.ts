import type { Page } from "@playwright/test";

interface SnapshotItem {
  readonly ref: string;
  readonly component: string;
  readonly label?: string;
  readonly actions: readonly string[];
  readonly checked?: unknown;
  readonly value?: unknown;
  readonly selected?: unknown;
}

interface AgentActResult {
  readonly ok: boolean;
  readonly error?: { readonly step: number; readonly message: string };
}

interface UiSdkAgentApi {
  snapshot(): SnapshotItem[];
  act(input: {
    steps: readonly { ref: string; action: string; args?: readonly unknown[] }[];
  }): Promise<AgentActResult>;
}

declare global {
  interface Window {
    __UI_SDK_AGENT__?: UiSdkAgentApi;
  }
}

export function getUiSdkSnapshot(page: Page): Promise<SnapshotItem[]> {
  return page.evaluate(() => {
    const agent = window["__UI_SDK_AGENT__"];
    if (agent === undefined) {
      throw new Error("Missing __UI_SDK_AGENT__");
    }
    return agent.snapshot();
  });
}

export function actWithUiSdk(
  page: Page,
  steps: readonly {
    readonly ref: string;
    readonly action: string;
    readonly args?: readonly unknown[];
  }[],
): Promise<AgentActResult> {
  return page.evaluate((payload) => {
    const agent = window["__UI_SDK_AGENT__"];
    if (agent === undefined) {
      throw new Error("Missing __UI_SDK_AGENT__");
    }
    return agent.act({ steps: payload });
  }, steps);
}
