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

export function getUiSdkSnapshot(page: Page): Promise<SnapshotItem[]> {
  return page.evaluate(() => {
    const agent = window["__UI_SDK_AGENT__"];
    if (agent === undefined) {
      throw new Error("Missing __UI_SDK_AGENT__");
    }
    return agent.snapshot().map((item): SnapshotItem => {
      if (item.label === undefined) {
        return {
          ref: item.ref,
          component: item.component,
          actions: item.actions,
          checked: item["checked"],
          value: item["value"],
          selected: item["selected"],
        };
      }
      return {
        ref: item.ref,
        component: item.component,
        label: item.label,
        actions: item.actions,
        checked: item["checked"],
        value: item["value"],
        selected: item["selected"],
      };
    });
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
  return page.evaluate(async (payload) => {
    const agent = window["__UI_SDK_AGENT__"];
    if (agent === undefined) {
      throw new Error("Missing __UI_SDK_AGENT__");
    }
    const result = await agent.act({
      steps: payload.map((step) =>
        step.args === undefined
          ? { ref: step.ref, action: step.action }
          : { ref: step.ref, action: step.action, args: [...step.args] },
      ),
    });
    return result.error === undefined ? { ok: result.ok } : { ok: result.ok, error: result.error };
  }, steps);
}
