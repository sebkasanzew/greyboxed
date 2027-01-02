import type { LevelConfig } from "@greyboxed/contracts";
import { isEditableEventTarget } from "./dev-host-types";

const LEVEL_KEY_MAP: Readonly<Record<string, number>> = { Digit1: 0, Digit2: 1, Digit3: 2 };

function isPlainBackquote(event: KeyboardEvent): boolean {
  return event.code === "Backquote" && !event.metaKey && !event.altKey;
}

function isDevChord(event: KeyboardEvent): boolean {
  return event.ctrlKey && event.shiftKey && event.code === "KeyD";
}

function isDevToggleEvent(event: KeyboardEvent): boolean {
  return isPlainBackquote(event) || isDevChord(event);
}

interface ReleaseKeyHandlers {
  readonly levels: readonly LevelConfig[];
  readonly toggleDev: () => Promise<void>;
  readonly getMode: () => string;
  readonly loadLevel: (level: LevelConfig) => Promise<LevelConfig>;
  readonly toggleMute: () => void;
}

function resolveShortcutLevel(
  levels: readonly LevelConfig[],
  code: string,
  mode: string,
): LevelConfig | undefined {
  if (mode === "inspect") return undefined;
  const index = LEVEL_KEY_MAP[code];
  return index === undefined ? undefined : levels[index];
}

function dispatchReleaseKey(event: KeyboardEvent, handlers: ReleaseKeyHandlers): void {
  if (event.code === "KeyM") {
    handlers.toggleMute();
    return;
  }
  if (isDevToggleEvent(event)) {
    event.preventDefault();
    void handlers.toggleDev();
    return;
  }
  const targetLevel = resolveShortcutLevel(handlers.levels, event.code, handlers.getMode());
  if (targetLevel !== undefined) void handlers.loadLevel(targetLevel);
}

export function bindReleaseKeyHandler(win: Window, handlers: ReleaseKeyHandlers): () => void {
  const onKeyDown = (event: KeyboardEvent): void => {
    if (!event.repeat && !isEditableEventTarget(event.target)) dispatchReleaseKey(event, handlers);
  };
  win.addEventListener("keydown", onKeyDown);
  return () => win.removeEventListener("keydown", onKeyDown);
}

export function readDevQueryParams(win: { readonly location: { readonly search: string } }): {
  readonly devRequested: boolean;
} {
  const params = new URLSearchParams(win.location.search);
  return { devRequested: params.get("dev") === "1" || params.get("dev") === "true" };
}
