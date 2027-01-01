import { EXPORT_GUIDE_CONTENT } from "../playground-editor-guide-svgs-export";
import { IMPORT_GUIDE_CONTENT } from "../playground-editor-guide-svgs-import";
import { readEventDetail } from "../ui/scene-entity-primitive";
import type { ExternalToolId } from "../ui/workbench-port";
import { el, setElementProp } from "./ui-helpers";

const TOOL_ITEMS: readonly (readonly [ExternalToolId, string])[] = [
  ["blender", "Blender 5"],
  ["godot", "Godot 4"],
  ["ue5", "Unreal Engine 5"],
];

const PREFIX_ROWS: readonly (readonly [string, string, string])[] = [
  ["SPAWN_PLAYER", "playerSpawn", 'gb_kind="spawn"'],
  ["COL_<id>", "staticObjects[]", "gb_collider, gb_color"],
  ["TRIG_goal_<id>", "triggerVolumes[]", "gb_trigger_kind (goal/hazard/checkpoint)"],
  [
    "PLAT_<id>",
    "kinematicPlatforms[]",
    "gb_platform_axis, gb_platform_amplitude, gb_platform_period",
  ],
  ["PROP_<id>", "props[]", "gb_prop_url, gb_random_xz, gb_collider"],
];

function isToolId(val: unknown): val is ExternalToolId {
  return val === "blender" || val === "godot" || val === "ue5";
}

export function buildDccTabs(
  doc: Document,
  prefix: "export" | "import",
  initialTool: ExternalToolId,
  onSelect: (tool: ExternalToolId) => void,
): { readonly element: HTMLElement; sync(tool: ExternalToolId): void } {
  const source = prefix === "export" ? EXPORT_GUIDE_CONTENT : IMPORT_GUIDE_CONTENT;
  const tabs = doc.createElement("ui-tabs");
  tabs.setAttribute("default-value", initialTool);
  const list = doc.createElement("ui-tabs-list");
  list.className = "gb-tabs-list";
  list.setAttribute("aria-label", `${prefix} 3D tool guide`);
  list.dataset["testid"] = `${prefix}-tool-tabs`;

  for (const [tool, label] of TOOL_ITEMS) {
    const tab = doc.createElement("ui-tabs-tab");
    tab.className = "gb-tabs-tab";
    tab.setAttribute("value", tool);
    const btn = el(doc, "button", undefined, label, `${prefix}-tab-${tool}`);
    btn.type = "button";
    tab.append(btn);
    list.append(tab);
  }
  tabs.append(list);

  let renderedTool: ExternalToolId | null = null;
  const guideWrap = el(doc, "div", "gb-col", undefined, `${prefix}-guide-body`);
  const renderPanel = (tool: ExternalToolId): void => {
    if (tool === renderedTool) return;
    renderedTool = tool;
    const guide = source[tool];
    const ol = el(doc, "ol", "gb-guide-steps");
    for (const step of guide.steps) ol.append(el(doc, "li", undefined, step));
    guideWrap.replaceChildren(guide.buildSvg(doc), ol);
  };
  renderPanel(initialTool);
  tabs.append(guideWrap);

  tabs.addEventListener("valuechange", (event) => {
    const next = readEventDetail(event).value;
    if (isToolId(next) && next !== renderedTool) {
      renderPanel(next);
      onSelect(next);
    }
  });

  return {
    element: tabs,
    sync(tool: ExternalToolId): void {
      if (tool !== renderedTool) {
        setElementProp(tabs, "value", tool);
        renderPanel(tool);
      }
    },
  };
}

export function buildPrefixTable(doc: Document): HTMLTableElement {
  const table = el(doc, "table", "gb-ref-table");
  const thead = doc.createElement("thead");
  const headRow = doc.createElement("tr");
  for (const title of ["Node Prefix", "Compiles To", "Custom Properties (gb_*)"]) {
    headRow.append(el(doc, "th", undefined, title));
  }
  thead.append(headRow);
  const tbody = doc.createElement("tbody");
  for (const [prefix, field, props] of PREFIX_ROWS) {
    const tr = doc.createElement("tr");
    tr.append(
      el(doc, "td", "gb-mono", prefix),
      el(doc, "td", undefined, field),
      el(doc, "td", "gb-mono", props),
    );
    tbody.append(tr);
  }
  table.append(thead, tbody);
  return table;
}

export type GlbModalKind = "dialog" | "drawer";

const MODAL_TAGS: Readonly<
  Record<
    GlbModalKind,
    {
      readonly root: string;
      readonly backdrop: string;
      readonly content: string;
      readonly title: string;
      readonly desc: string;
      readonly close: string;
    }
  >
> = {
  dialog: {
    root: "ui-dialog",
    backdrop: "ui-dialog-backdrop",
    content: "ui-dialog-content",
    title: "ui-dialog-title",
    desc: "ui-dialog-description",
    close: "ui-dialog-close",
  },
  drawer: {
    root: "ui-drawer",
    backdrop: "ui-drawer-backdrop",
    content: "ui-drawer-content",
    title: "ui-drawer-title",
    desc: "ui-drawer-description",
    close: "ui-drawer-close",
  },
};

export function createModalShell(
  doc: Document,
  kind: GlbModalKind,
  testId: string,
  titleText: string,
  descText: string,
  closeTestId: string,
): { readonly root: HTMLElement; readonly body: HTMLElement } {
  const tags = MODAL_TAGS[kind];
  const root = doc.createElement(tags.root);
  if (kind === "drawer") root.setAttribute("side", "right");
  root.dataset["testid"] = testId;
  const backdrop = doc.createElement(tags.backdrop);
  backdrop.setAttribute("hidden", "");
  const content = doc.createElement(tags.content);
  content.setAttribute("hidden", "");
  const head = el(doc, "div", "gb-row-between");
  const titleWrap = el(doc, "div", "gb-col");
  const titleEl = doc.createElement(tags.title);
  titleEl.textContent = titleText;
  const descEl = doc.createElement(tags.desc);
  descEl.className = "gb-muted";
  descEl.textContent = descText;
  titleWrap.append(titleEl, descEl);
  const closeWrap = doc.createElement(tags.close);
  const closeBtn = el(doc, "button", "gb-btn gb-btn-sm", "Close", closeTestId);
  closeBtn.type = "button";
  closeWrap.append(closeBtn);
  head.append(titleWrap, closeWrap);
  const body = el(doc, "div", "gb-col");
  content.append(head, body);
  root.append(backdrop, content);
  return { root, body };
}
