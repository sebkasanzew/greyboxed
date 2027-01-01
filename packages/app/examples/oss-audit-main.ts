import { createUiSelect, ensureUiSelectRegistered } from "../src/ui/select-control";
import { buildDecisionMarkdown } from "./oss-audit-competitive";
import { SUBSYSTEM_AUDITS, type SubsystemAudit, VERDICT_FILTERS } from "./oss-audit-data";
import {
  type ActiveTab,
  type FilterValue,
  filterAndSortItems,
  getEl,
  getInput,
  getTextArea,
  parseSortMode,
  type SortMode,
} from "./oss-audit-dom";
import {
  clearElement,
  createEl,
  renderCompetitiveView,
  renderDetailDrawer,
  renderKpiStrip,
  verdictBadgeClass,
} from "./oss-audit-render";

interface OssAuditWindowState {
  activeTab: ActiveTab;
  verdictFilter: FilterValue;
  visibleCount: number;
  selectedSubsystemId: string | null;
  sortMode: SortMode;
  exportedMarkdownLength: number;
}

declare global {
  interface Window {
    __OSS_AUDIT_STATE__?: OssAuditWindowState;
  }
}

function createSubsystemCard(
  item: SubsystemAudit,
  isSelected: boolean,
  onSelect: (id: string) => void,
): HTMLButtonElement {
  const card = createEl("button", "subsystem-card");
  card.type = "button";
  card.dataset["subsystemId"] = item.id;
  card.dataset["testid"] = `subsystem-card-${item.id}`;
  card.setAttribute("aria-pressed", String(isSelected));
  if (isSelected) card.classList.add("is-selected");
  const top = createEl("div", "card-top");
  top.append(createEl("span", "card-title", item.name));
  top.append(createEl("span", verdictBadgeClass(item.verdict), item.verdict));
  const bottom = createEl("div", "card-meta");
  bottom.append(createEl("span", "", item.area));
  bottom.append(createEl("span", "", `P${item.priority} · ${item.customLoc} LoC`));
  card.append(top, bottom);
  card.addEventListener("click", () => onSelect(item.id));
  return card;
}

const TAB_KEY_HANDLERS: Readonly<Record<string, (current: ActiveTab) => ActiveTab>> = {
  ArrowRight: (current) => (current === "oss" ? "competitive" : "oss"),
  ArrowLeft: (current) => (current === "oss" ? "competitive" : "oss"),
  Home: () => "oss",
  End: () => "competitive",
};

function resolveTabKey(key: string, current: ActiveTab): ActiveTab | null {
  const handler = TAB_KEY_HANDLERS[key];
  return handler !== undefined ? handler(current) : null;
}

function populateSubsystemList(
  listEl: HTMLElement,
  items: readonly SubsystemAudit[],
  selectedId: string | null,
  onSelect: (id: string) => void,
): void {
  clearElement(listEl);
  if (items.length === 0) {
    listEl.append(createEl("p", "empty-state", "No subsystems match the current filter."));
    return;
  }
  listEl.append(
    ...items.map((item) => createSubsystemCard(item, item.id === selectedId, onSelect)),
  );
}

async function init(): Promise<void> {
  await ensureUiSelectRegistered();
  const tabOss = getEl("tab-oss");
  const tabCompetitive = getEl("tab-competitive");
  const panelOss = getEl("panel-oss");
  const panelCompetitive = getEl("panel-competitive");
  const filterRow = getEl("verdict-filters");
  const searchInput = getInput("oss-search");
  const sortSlot = getEl("oss-sort-slot");
  const listEl = getEl("subsystem-list");
  const detailEl = getEl("detail-drawer");
  const exportOutput = getTextArea("export-output");
  const exportWrap = getEl("export-wrap");
  const copyStatus = getEl("copy-status");
  const resultCount = getEl("result-count");

  renderKpiStrip(getEl("kpi-strip"), SUBSYSTEM_AUDITS);
  renderCompetitiveView(
    getEl("uniqueness-scorecard"),
    getEl("engines-tbody"),
    getEl("agent-starters-list"),
    getEl("decision-guide"),
  );

  let activeTab: ActiveTab = "oss";
  let verdictFilter: FilterValue = "All";
  let sortMode: SortMode = "priority";
  let selectedId: string | null = SUBSYSTEM_AUDITS[0]?.id ?? null;
  let currentVisible: SubsystemAudit[] = [...SUBSYSTEM_AUDITS];
  let exportedMarkdownLength = 0;

  const publishState = (): void => {
    window["__OSS_AUDIT_STATE__"] = {
      activeTab,
      verdictFilter,
      visibleCount: currentVisible.length,
      selectedSubsystemId: selectedId,
      sortMode,
      exportedMarkdownLength,
    };
  };

  const renderFilters = (): void => {
    clearElement(filterRow);
    for (const value of VERDICT_FILTERS) {
      const btn = createEl("button", "filter-pill", value);
      btn.type = "button";
      const isSelected = verdictFilter === value;
      btn.setAttribute("aria-pressed", String(isSelected));
      btn.classList.toggle("is-active", isSelected);
      btn.addEventListener("click", () => {
        verdictFilter = value;
        renderFilters();
        renderListAndDetail();
      });
      filterRow.append(btn);
    }
  };

  const selectCard = (id: string): void => {
    selectedId = id;
    renderListAndDetail();
  };

  const renderListAndDetail = (): void => {
    currentVisible = filterAndSortItems(
      SUBSYSTEM_AUDITS,
      verdictFilter,
      searchInput.value,
      sortMode,
    );
    resultCount.textContent = `${currentVisible.length} of ${SUBSYSTEM_AUDITS.length} subsystems`;
    const activeItem = currentVisible.find((item) => item.id === selectedId) ?? currentVisible[0];
    selectedId = activeItem?.id ?? null;
    populateSubsystemList(listEl, currentVisible, selectedId, selectCard);
    renderDetailDrawer(detailEl, activeItem);
    publishState();
  };

  const sortSelect = createUiSelect(document, {
    id: "oss-sort",
    ariaLabel: "Sort by",
    initialValue: "priority",
    options: [
      { value: "priority", label: "Priority (P1 first)" },
      { value: "loc", label: "Custom LoC (high to low)" },
      { value: "name", label: "Name (A–Z)" },
    ],
    onChange: (value) => {
      sortMode = parseSortMode(value);
      renderListAndDetail();
    },
  });
  sortSlot.replaceChildren(sortSelect.element);

  const setActiveTab = (next: ActiveTab): void => {
    activeTab = next;
    const isOss = next === "oss";
    tabOss.setAttribute("aria-selected", String(isOss));
    tabCompetitive.setAttribute("aria-selected", String(!isOss));
    tabOss.tabIndex = isOss ? 0 : -1;
    tabCompetitive.tabIndex = isOss ? -1 : 0;
    if (isOss) {
      panelOss.removeAttribute("hidden");
      panelCompetitive.setAttribute("hidden", "until-found");
    } else {
      panelCompetitive.removeAttribute("hidden");
      panelOss.setAttribute("hidden", "until-found");
    }
    publishState();
  };

  const onTabKeyDown = (event: KeyboardEvent): void => {
    const next = resolveTabKey(event.key, activeTab);
    if (next === null) return;
    event.preventDefault();
    setActiveTab(next);
    (next === "oss" ? tabOss : tabCompetitive).focus();
  };

  tabOss.addEventListener("click", () => setActiveTab("oss"));
  tabCompetitive.addEventListener("click", () => setActiveTab("competitive"));
  panelOss.addEventListener("beforematch", () => setActiveTab("oss"));
  panelCompetitive.addEventListener("beforematch", () => setActiveTab("competitive"));
  tabOss.addEventListener("keydown", onTabKeyDown);
  tabCompetitive.addEventListener("keydown", onTabKeyDown);
  searchInput.addEventListener("input", renderListAndDetail);

  getEl("btn-export-md").addEventListener("click", () => {
    const md = buildDecisionMarkdown(currentVisible, verdictFilter, searchInput.value.trim());
    exportOutput.value = md;
    exportedMarkdownLength = md.length;
    exportWrap.removeAttribute("hidden");
    copyStatus.textContent = "";
    publishState();
  });

  getEl("btn-copy-md").addEventListener("click", () => {
    void navigator.clipboard.writeText(exportOutput.value).then(
      () => {
        copyStatus.textContent = "Copied Markdown to clipboard.";
      },
      () => {
        copyStatus.textContent = "Select text above to copy manually.";
      },
    );
  });

  renderFilters();
  renderListAndDetail();
}

void init();
