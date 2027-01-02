import { type AgentAction, createAgent, registerTools } from "@ui-sdk/web/agent";

export type AppUiAgent = ReturnType<typeof createAgent>;

export type AgentAllowFn = (
  step: AgentAction,
  context: { signal: AbortSignal },
) => boolean | Promise<boolean>;

export interface AppUiAgentOptions {
  readonly allow?: AgentAllowFn;
  readonly registerWebMcp?: boolean;
}

export interface AppUiAgentHandle {
  readonly agent: AppUiAgent;
  dispose(): void;
}

declare global {
  interface Window {
    __UI_SDK_AGENT__?: AppUiAgent;
  }
}

const DEFAULT_ALLOW: AgentAllowFn = (step) => step.confirm === undefined;

function maybeRegisterWebMcp(agent: AppUiAgent, allow: AgentAllowFn): (() => void) | undefined {
  const hasModelContext = "modelContext" in document && Boolean(document.modelContext);
  return hasModelContext ? registerTools(agent, { allow }) : undefined;
}

/**
 * Creates the shared `@ui-sdk` agent bridge before UI components mount, exposes it on
 * `window.__UI_SDK_AGENT__`, and registers WebMCP tools when `document.modelContext` exists.
 */
export function createAppUiAgent(options: AppUiAgentOptions = {}): AppUiAgentHandle {
  const { allow, registerWebMcp = true } = options;
  const agent = createAgent(allow === undefined ? undefined : { allow });
  window["__UI_SDK_AGENT__"] = agent;
  const unregisterTools = registerWebMcp
    ? maybeRegisterWebMcp(agent, allow ?? DEFAULT_ALLOW)
    : undefined;

  return {
    agent,
    dispose(): void {
      unregisterTools?.();
      if (window["__UI_SDK_AGENT__"] === agent) {
        delete window["__UI_SDK_AGENT__"];
      }
    },
  };
}
