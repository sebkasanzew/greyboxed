import { el } from "./ui-helpers";

interface RailPopoverShell {
  readonly element: HTMLElement;
  readonly button: HTMLButtonElement;
  readonly dot: HTMLSpanElement;
  readonly chip: HTMLSpanElement;
  readonly body: HTMLDivElement;
}

export function createFileInput(
  doc: Document,
  accept: string,
  testId: string,
  onFile: (file: File) => void,
): HTMLInputElement {
  const input = el(doc, "input", undefined, undefined, testId);
  input.type = "file";
  input.accept = accept;
  input.hidden = true;
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (file !== undefined) onFile(file);
    input.value = "";
  });
  return input;
}

export function createRailPopoverShell(
  doc: Document,
  config: {
    readonly label: string;
    readonly buttonTestId: string;
    readonly contentTestId: string;
    readonly initialDotClass?: string;
  },
): RailPopoverShell {
  const pop = doc.createElement("ui-popover");
  pop.className = "gbw-schema-popover";
  const trig = doc.createElement("ui-popover-trigger");
  const button = el(doc, "button", "gb-btn gbw-schema-btn", undefined, config.buttonTestId);
  button.type = "button";
  const dot = el(doc, "span", config.initialDotClass ?? "gb-dot");
  const chip = el(doc, "span", "gb-mono gbw-schema-count", "");
  chip.hidden = true;
  button.append(dot, el(doc, "span", "gbw-schema-label", config.label), chip);
  trig.append(button);

  const content = doc.createElement("ui-popover-content");
  content.setAttribute("side", "right");
  content.setAttribute("side-offset", "20");
  content.setAttribute("hidden", "");
  content.dataset["testid"] = config.contentTestId;

  const body = el(doc, "div", "gb-popover-wide");
  content.append(body);
  pop.append(trig, content);
  return { element: pop, button, dot, chip, body };
}
