export interface HtmlSurfaceActionEvent {
  readonly surfaceId: string;
  readonly action: string;
  readonly eventType: "click" | "input" | "keydown";
  readonly value?: string;
}

function hasClosest(
  value: unknown,
): value is { closest(selector: string): { getAttribute(name: string): string | null } | null } {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof Reflect.get(value, "closest") === "function"
  );
}

function readInputValue(target: unknown): string | undefined {
  if (typeof target !== "object" || target === null) return undefined;
  const tag = Reflect.get(target, "tagName");
  if (tag !== "INPUT" && tag !== "TEXTAREA") return undefined;
  const value = Reflect.get(target, "value");
  return typeof value === "string" ? value : undefined;
}

export function extractActionPayload(
  surfaceId: string,
  event: { readonly target: EventTarget | null },
  eventType: HtmlSurfaceActionEvent["eventType"],
): HtmlSurfaceActionEvent | null {
  const target: unknown = event.target;
  if (!hasClosest(target)) {
    return null;
  }
  const actionEl = target.closest("[data-surface-action]");
  if (actionEl === null) {
    return null;
  }
  const action = actionEl.getAttribute("data-surface-action");
  if (action === null || action.length === 0) {
    return null;
  }
  const value = readInputValue(target);
  return value === undefined
    ? { surfaceId, action, eventType }
    : { surfaceId, action, eventType, value };
}
