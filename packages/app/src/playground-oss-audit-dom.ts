import type { AuditVerdict, SubsystemAudit } from "./playground-oss-audit-data";

export type ActiveTab = "oss" | "competitive";
export type SortMode = "priority" | "loc" | "name";
export type FilterValue = "All" | AuditVerdict;

export function getEl(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (el === null) {
    throw new Error(`Missing required element #${id}`);
  }
  return el;
}

export function getInput(id: string): HTMLInputElement {
  const el = getEl(id);
  if (!(el instanceof HTMLInputElement)) {
    throw new Error(`Expected HTMLInputElement for #${id}`);
  }
  return el;
}

export function getSelect(id: string): HTMLSelectElement {
  const el = getEl(id);
  if (!(el instanceof HTMLSelectElement)) {
    throw new Error(`Expected HTMLSelectElement for #${id}`);
  }
  return el;
}

export function getTextArea(id: string): HTMLTextAreaElement {
  const el = getEl(id);
  if (!(el instanceof HTMLTextAreaElement)) {
    throw new Error(`Expected HTMLTextAreaElement for #${id}`);
  }
  return el;
}

export function parseSortMode(value: string): SortMode {
  if (value === "loc" || value === "name") {
    return value;
  }
  return "priority";
}

const SORT_COMPARATORS: Readonly<
  Record<SortMode, (a: SubsystemAudit, b: SubsystemAudit) => number>
> = {
  priority: (a, b) =>
    a.priority - b.priority || b.customLoc - a.customLoc || a.name.localeCompare(b.name),
  loc: (a, b) =>
    b.customLoc - a.customLoc || a.priority - b.priority || a.name.localeCompare(b.name),
  name: (a, b) => a.name.localeCompare(b.name),
};

function matchesSearch(item: SubsystemAudit, query: string): boolean {
  if (query === "") {
    return true;
  }
  const haystack = [
    item.id,
    item.name,
    item.area,
    item.verdict,
    item.customSummary,
    item.rationale,
    ...item.candidates.map((c) => `${c.name} ${c.license} ${c.notes}`),
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(query);
}

export function filterAndSortItems(
  items: readonly SubsystemAudit[],
  verdictFilter: FilterValue,
  searchQuery: string,
  sortMode: SortMode,
): SubsystemAudit[] {
  const query = searchQuery.trim().toLowerCase();
  const filtered = items.filter(
    (item) =>
      (verdictFilter === "All" || item.verdict === verdictFilter) && matchesSearch(item, query),
  );
  return filtered.toSorted(SORT_COMPARATORS[sortMode]);
}
