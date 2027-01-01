import { DECISION_RULES, UNIQUENESS_DIMENSIONS } from "./playground-oss-audit-competitive";
import type { AuditVerdict, OssCandidate, SubsystemAudit } from "./playground-oss-audit-data";
import { AGENT_STARTERS, ENGINE_COMPARISONS } from "./playground-oss-audit-engines";

export function clearElement(el: HTMLElement): void {
  el.replaceChildren();
}

export function createEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className !== undefined && className !== "") {
    el.className = className;
  }
  if (text !== undefined) {
    el.textContent = text;
  }
  return el;
}

const VERDICT_BADGE_CLASSES: Readonly<Record<AuditVerdict, string>> = {
  "Replace Now": "badge badge-replace",
  "Adopt Now": "badge badge-adopt",
  "Hybrid / Adopt Later": "badge badge-hybrid",
  "Keep Custom": "badge badge-keep",
  "Quarantine / Freeze": "badge badge-quarantine",
};

export function verdictBadgeClass(verdict: AuditVerdict): string {
  return VERDICT_BADGE_CLASSES[verdict];
}

export function renderKpiStrip(container: HTMLElement, allItems: readonly SubsystemAudit[]): void {
  clearElement(container);
  const replaceAdopt = allItems.filter(
    (item) => item.verdict === "Replace Now" || item.verdict === "Adopt Now",
  ).length;
  const hybrid = allItems.filter((item) => item.verdict === "Hybrid / Adopt Later").length;
  const keepCustom = allItems.filter((item) => item.verdict === "Keep Custom").length;
  const totalLoc = allItems.reduce((sum, item) => sum + item.customLoc, 0);

  const metrics: readonly { label: string; value: string; tone: string }[] = [
    { label: "Total Audited", value: String(allItems.length), tone: "kpi-cyan" },
    { label: "Replace / Adopt Now", value: String(replaceAdopt), tone: "kpi-emerald" },
    { label: "Hybrid / Later", value: String(hybrid), tone: "kpi-amber" },
    { label: "Keep Custom", value: String(keepCustom), tone: "kpi-slate" },
    { label: "Audited Custom LoC", value: totalLoc.toLocaleString("en-US"), tone: "kpi-cyan" },
  ];

  for (const metric of metrics) {
    const card = createEl("div", `kpi-card ${metric.tone}`);
    card.append(createEl("span", "kpi-value", metric.value));
    card.append(createEl("span", "kpi-label", metric.label));
    container.append(card);
  }
}

function createCandidateCard(candidate: OssCandidate): HTMLElement {
  const card = createEl("div", "candidate-card");
  const head = createEl("div", "candidate-head");
  const link = createEl("a", "candidate-link", candidate.name);
  link.href = candidate.url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  head.append(link, createEl("span", "candidate-stars", candidate.stars));

  const meta = createEl("p", "candidate-meta", `${candidate.license} · ${candidate.maintenance}`);
  const notes = createEl("p", "candidate-notes", candidate.notes);
  card.append(head, meta, notes);
  return card;
}

export function renderDetailDrawer(container: HTMLElement, item: SubsystemAudit | undefined): void {
  clearElement(container);
  if (item === undefined) {
    container.append(
      createEl("p", "empty-state", "Select a subsystem card to inspect custom vs OSS trade-offs."),
    );
    return;
  }

  const header = createEl("div", "detail-header");
  header.append(createEl("h2", "detail-title", item.name));
  header.append(createEl("span", verdictBadgeClass(item.verdict), item.verdict));

  const metaRow = createEl(
    "p",
    "detail-meta",
    `Area: ${item.area} · Priority: P${item.priority} · Custom LoC: ${item.customLoc}`,
  );

  const compareGrid = createEl("div", "detail-compare");

  const customBox = createEl("section", "compare-box");
  customBox.append(createEl("h3", "compare-heading", "Our Custom Implementation"));
  customBox.append(createEl("p", "compare-text", item.customSummary));
  customBox.append(createEl("h4", "compare-subhead", "Verdict Rationale"));
  customBox.append(createEl("p", "compare-text", item.rationale));
  customBox.append(createEl("h4", "compare-subhead", "Trigger to Revisit"));
  customBox.append(createEl("p", "compare-trigger", item.triggerToRevisit));

  const ossBox = createEl("section", "compare-box");
  ossBox.append(createEl("h3", "compare-heading", "Top OSS Candidates"));
  if (item.candidates.length === 0) {
    ossBox.append(
      createEl(
        "p",
        "compare-text",
        "No drop-in replacement recommended. Keep custom boundary or remain frozen until real product needs arise.",
      ),
    );
  } else {
    for (const candidate of item.candidates) {
      ossBox.append(createCandidateCard(candidate));
    }
  }

  compareGrid.append(customBox, ossBox);
  container.append(header, metaRow, compareGrid);
}

function renderScorecard(container: HTMLElement): void {
  clearElement(container);
  for (const dim of UNIQUENESS_DIMENSIONS) {
    const row = createEl("div", "score-row");
    const labelLine = createEl("div", "score-label-line");
    labelLine.append(createEl("span", "score-name", dim.label));
    labelLine.append(createEl("span", "score-num", `${dim.score.toFixed(1)} / 10`));
    const track = createEl("div", "score-track");
    const fill = createEl("div", `score-fill tone-${dim.tone}`);
    fill.style.width = `${Math.round(dim.score * 10)}%`;
    track.append(fill);
    row.append(labelLine, track, createEl("p", "score-note", dim.note));
    container.append(row);
  }
}

function renderEnginesTable(container: HTMLElement): void {
  clearElement(container);
  for (const engine of ENGINE_COMPARISONS) {
    const tr = createEl("tr");
    const nameCell = createEl("th");
    nameCell.scope = "row";
    if (engine.url !== undefined) {
      const link = createEl("a", "table-link", engine.name);
      link.href = engine.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      nameCell.append(link);
    } else {
      nameCell.textContent = engine.name;
    }
    tr.append(
      nameCell,
      createEl("td", "", engine.maintainerLicense),
      createEl("td", "", engine.stars),
      createEl("td", "", engine.techStack),
      createEl("td", "", engine.standout),
    );
    container.append(tr);
  }
}

function renderAgentStarters(container: HTMLElement): void {
  clearElement(container);
  for (const starter of AGENT_STARTERS) {
    const item = createEl("li", "starter-item");
    const link = createEl("a", "table-link", starter.name);
    link.href = starter.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    item.append(
      link,
      createEl("span", "starter-stars", starter.stars),
      createEl("span", "starter-focus", starter.focus),
    );
    container.append(item);
  }
}

function renderDecisionGuide(container: HTMLElement): void {
  clearElement(container);
  for (const rule of DECISION_RULES) {
    const card = createEl("div", "guide-card");
    card.append(createEl("h4", "guide-pick", `Pick ${rule.pick}`));
    card.append(createEl("p", "guide-when", rule.when));
    container.append(card);
  }
}

export function renderCompetitiveView(
  scorecardEl: HTMLElement,
  enginesBodyEl: HTMLElement,
  startersEl: HTMLElement,
  guideEl: HTMLElement,
): void {
  renderScorecard(scorecardEl);
  renderEnginesTable(enginesBodyEl);
  renderAgentStarters(startersEl);
  renderDecisionGuide(guideEl);
}
