import { RELATIONS, TREATY_CATALOG, TREATY_KINDS } from "@/data/diplomacy";
import { Diplomacy } from "@/model/political/diplomacy";
import type { TreatyKind } from "@/types/diplomacy";
import { t } from "@/utils/i18n";
import { rn, si } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";
import type { StateDiplomacyRow, StateDossier } from "./state-overview";

export type DiplomacyTabDeps = {
  activeRelationFilter: string;
  draftTargetId: number;
  draftTreatyKind: TreatyKind;
  relationPriority: Record<string, number>;
  relationBadgeStyles: Record<string, { bg: string; color: string; border: string }>;
  kinshipLabel: (kinship: -1 | 0 | 1 | 2) => string;
  formatPrice: (val: number) => string;
  renderSearchToolbar: (scope: string, placeholder: string, extraHtml?: string) => string;
  renderExportButtons: () => string;
  renderSortTh: (tableId: string, col: number, type: "text" | "num", label: string, align?: "right") => string;
  rowFilterAttrs: (group: string, searchText: string, relation?: string) => string;
};

function formatSignedScore(val: number): string {
  const rounded = Math.round(val);
  return rounded > 0 ? `+${rounded}` : String(rounded);
}

function formatMonthsRemaining(months: number | null): string {
  if (months === null) return t("Indefinite");
  const m = Math.max(0, Math.round(months));
  const y = Math.floor(m / 12);
  const rem = m % 12;
  if (y && rem) return `${y}y ${rem}m`;
  if (y) return `${y}y`;
  return `${rem}m`;
}

function getStateDisplayName(stateId: number): string {
  const s = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
  return s?.fullName || s?.name || `${t("State")} ${stateId}`;
}

function renderActionDesk(d: StateDossier, deps: DiplomacyTabDeps): string {
  if (!d.diplomacy.rows.length) return "";
  const validTargets = d.diplomacy.rows;
  const targetId = validTargets.some(r => r.stateId === deps.draftTargetId)
    ? deps.draftTargetId
    : validTargets[0].stateId;
  const treatyKind = TREATY_CATALOG[deps.draftTreatyKind] ? deps.draftTreatyKind : "non_aggression";

  const editMode = Diplomacy.getEditMode();
  const evalRes = Diplomacy.evaluateTreatyProposal(d.stateId, targetId, treatyKind);
  const canSign = !evalRes.blockedReason && (evalRes.accepted || editMode === "sandbox");

  const targetOptions = validTargets
    .map(
      r =>
        `<option value="${r.stateId}"${r.stateId === targetId ? " selected" : ""}>${escapeHtml(r.fullName)} (${formatSignedScore(r.opinion)})</option>`
    )
    .join("");

  const treatyOptions = TREATY_KINDS.map(k => {
    const def = TREATY_CATALOG[k];
    return `<option value="${k}"${k === treatyKind ? " selected" : ""}>${escapeHtml(def.label)}</option>`;
  }).join("");

  const reasonsHtml = evalRes.blockedReason
    ? `<span class="so-pol-delta neg">${escapeHtml(evalRes.blockedReason)}</span>`
    : evalRes.reasons
        .map(
          r =>
            `<span class="so-pol-delta ${r.value > 0 ? "pos" : r.value < 0 ? "neg" : "neutral"}">${escapeHtml(r.label)} ${formatSignedScore(r.value)}</span>`
        )
        .join("");

  const verdictBadge = evalRes.blockedReason
    ? `<span class="so-badge warn">${t("Blocked")}</span>`
    : editMode === "sandbox"
      ? `<span class="so-badge accent">${t("Sandbox Decree")}</span>`
      : evalRes.accepted
        ? `<span class="so-badge accent">${t("Will Accept")} (${formatSignedScore(evalRes.acceptanceScore)})</span>`
        : `<span class="so-badge warn">${t("Declined")} (${formatSignedScore(evalRes.acceptanceScore)})</span>`;

  return /* html */ `
    <div class="so-section so-dip-desk">
      <div class="so-section-head">
        <h4>${t("Diplomatic Action Desk")}</h4>
        <div class="so-subtabs">
          <button type="button" class="so-subtab ${editMode === "simulation" ? "active" : ""}" data-action="setDiplomacyEditMode" data-mode="simulation" data-tip="${t("Target state acceptance score governs treaty proposals")}">${t("Simulation Mode")}</button>
          <button type="button" class="so-subtab ${editMode === "sandbox" ? "active" : ""}" data-action="setDiplomacyEditMode" data-mode="sandbox" data-tip="${t("Worldbuilder sandbox mode: enact treaties directly by decree")}">${t("Instant Sandbox")}</button>
        </div>
      </div>
      <div class="so-dip-controls">
        <label class="so-pol-pillar">
          <span>${t("Partner State")}</span>
          <select data-diplomacy-target>${targetOptions}</select>
        </label>
        <label class="so-pol-pillar">
          <span>${t("Treaty Type")}</span>
          <select data-diplomacy-treaty>${treatyOptions}</select>
        </label>
        <div class="so-dip-submit">
          ${verdictBadge}
          <button type="button" class="so-btn primary" data-action="signDiplomaticTreaty" data-target-id="${targetId}" data-treaty-kind="${treatyKind}"${canSign ? "" : " disabled"}>${t("Propose & Sign")}</button>
        </div>
      </div>
      <div class="so-pol-delta-row">${reasonsHtml}</div>
    </div>`;
}

function renderActiveTreatiesSection(d: StateDossier, formatPrice: (val: number) => string): string {
  const treaties = d.diplomacy.snapshot.activeTreaties;
  if (!treaties.length) return "";

  const rowsHtml = treaties
    .map(tr => {
      const def = TREATY_CATALOG[tr.kind];
      const partnerId = tr.fromStateId === d.stateId ? tr.toStateId : tr.fromStateId;
      const partnerName = getStateDisplayName(partnerId);
      const dirLabel =
        tr.kind === "reparations"
          ? tr.fromStateId === d.stateId
            ? t("Paying")
            : t("Receiving")
          : tr.kind === "guarantee"
            ? tr.fromStateId === d.stateId
              ? t("Guarantor")
              : t("Guaranteed")
            : t("Mutual");
      const valueText = tr.annualValue ? `${formatPrice(tr.annualValue)}/${t("yr")}` : "—";
      return `<tr>
        <td><span class="so-rel-badge" style="background:${def.badgeColor};color:#fff;border-color:${def.badgeColor}">${escapeHtml(def.label)}</span></td>
        <td><button type="button" class="so-link-btn" data-action="inspectState" data-id="${partnerId}">${escapeHtml(partnerName)}</button></td>
        <td><span class="so-badge">${escapeHtml(dirLabel)}</span></td>
        <td>${formatMonthsRemaining(tr.remainingMonths)}</td>
        <td class="right">${escapeHtml(valueText)}</td>
        <td class="right"><button type="button" class="so-mini-btn" data-action="breakDiplomaticTreaty" data-treaty-id="${escapeHtml(tr.id)}">${t("Break")}</button></td>
      </tr>`;
    })
    .join("");

  return /* html */ `
    <div class="so-section">
      <div class="so-section-head">
        <h4>${t("Active Treaties")}</h4>
        <span class="so-count">${treaties.length}</span>
      </div>
      <div class="so-table-wrap">
        <table class="so-table" data-sort-table="diplomacy-treaties">
          <thead><tr>
            <th>${t("Treaty")}</th>
            <th>${t("Partner")}</th>
            <th>${t("Terms")}</th>
            <th>${t("Remaining")}</th>
            <th class="right">${t("Annual Value")}</th>
            <th class="right">${t("Action")}</th>
          </tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>`;
}

function renderDiplomacyChronicle(d: StateDossier): string {
  const entries = d.diplomacy.log;
  if (!entries.length) return "";
  return /* html */ `
    <div class="so-panel">
      <div class="so-section-head"><h4>${t("Recent Diplomatic Chronicle")}</h4></div>
      ${entries
        .map(
          ev =>
            `<div class="so-kv"><span><b>[${t("Cycle")} ${ev.cycle}]</b> ${escapeHtml(ev.summary)}</span><span class="so-muted">${escapeHtml(ev.kind.replace(/_/g, " "))}</span></div>`
        )
        .join("")}
    </div>`;
}

function renderRowOpinionCell(row: StateDiplomacyRow): string {
  const cls = row.opinion >= 15 ? "so-pol-leg-pos" : row.opinion <= -15 ? "so-pol-leg-neg" : "";
  return `<td class="right ${cls}" data-sort-val="${row.opinion}" data-tip="${escapeHtml(row.opinionDrivers || t("Neutral stance"))}"><b>${formatSignedScore(row.opinion)}</b></td>`;
}

export function renderDiplomacyTabContent(d: StateDossier, deps: DiplomacyTabDeps): string {
  const { activeRelationFilter, relationPriority, relationBadgeStyles, kinshipLabel, formatPrice } = deps;
  const snap = d.diplomacy.snapshot;
  const relOrder = Object.keys(RELATIONS).filter(r => d.diplomacy.counts.has(r));

  const pillsHtml = [
    `<button type="button" class="so-rel-pill ${activeRelationFilter === "all" ? "active" : ""}" data-rel-filter="all">${t("All")} (${d.diplomacy.rows.length})</button>`,
    ...relOrder.map(rel => {
      const count = d.diplomacy.counts.get(rel) || 0;
      const badge = relationBadgeStyles[rel];
      const color = badge?.bg || RELATIONS[rel]?.color || "#e0e0e0";
      return `<button type="button" class="so-rel-pill ${activeRelationFilter === rel ? "active" : ""}" data-rel-filter="${escapeHtml(rel)}" style="border-left: 4px solid ${escapeHtml(color)}">${escapeHtml(RELATIONS[rel]?.label || rel)} (${count})</button>`;
    })
  ].join("");

  const rowsHtml = d.diplomacy.rows
    .map(row => {
      const kinText = kinshipLabel(row.kinship);
      const relPriority = relationPriority[row.relation] ?? 99;
      const badge = relationBadgeStyles[row.relation];
      const badgeStyle = badge
        ? `background: ${badge.bg}; color: ${badge.color}; border-color: ${badge.border}`
        : `background: ${escapeHtml(row.relationColor)}`;
      const treatyBadges = row.treaties.length
        ? row.treaties.map(lbl => `<span class="so-badge accent">${escapeHtml(lbl)}</span>`).join(" ")
        : `<span class="so-muted">—</span>`;
      const treatySearch = row.treaties.join(" ");
      return `<tr ${deps.rowFilterAttrs("diplomacy", `${row.fullName} ${row.form} ${row.relation} ${kinText} ${row.tradeStatus} ${treatySearch}`, row.relation)}>
        <td data-sort-val="${escapeHtml(row.fullName)}"><span class="so-swatch" style="background: ${escapeHtml(row.color)}"></span><button type="button" class="so-link-btn" data-action="inspectState" data-id="${row.stateId}">${escapeHtml(row.fullName)}</button></td>
        <td data-sort-val="${relPriority}"><span class="so-rel-badge" style="${badgeStyle}">${escapeHtml(RELATIONS[row.relation]?.label || row.relation)}</span></td>
        ${renderRowOpinionCell(row)}
        <td data-sort-val="${escapeHtml(treatySearch)}">${treatyBadges}</td>
        <td data-sort-val="${escapeHtml(row.tradeStatus)}">${row.tradeStatus ? `<span class="so-badge ${row.tradeStatus === "Sanctions" || row.tradeStatus === "War Embargo" ? "" : "accent"}">${escapeHtml(row.tradeStatus)}</span>` : `<span class="so-muted">—</span>`}</td>
        <td data-sort-val="${row.kinship}"><span class="so-badge ${row.kinship >= 0 ? "accent" : ""}">${escapeHtml(kinText)}</span></td>
        <td class="right" data-sort-val="${row.population}">${si(row.population)}</td>
        <td class="right" data-sort-val="${row.gdp ?? -1}">${row.gdp !== null ? formatPrice(row.gdp) : "—"}</td>
        <td class="right" data-sort-val="${row.troops}">${si(row.troops)}</td>
      </tr>`;
    })
    .join("");

  const visibleInitial = d.diplomacy.rows.filter(
    r => activeRelationFilter === "all" || r.relation === activeRelationFilter
  ).length;

  const gpLabel = snap.greatPowerRank ? `#${snap.greatPowerRank}` : "—";
  const gpBadge = snap.isGreatPower ? `<span class="so-badge accent">${t("Great Power")}</span>` : "";

  return /* html */ `
    <div class="so-grid">
      <div class="so-card"><div class="so-card-label">${t("Great Power Rank")}</div><div class="so-card-val">${gpLabel} ${gpBadge}</div><div class="so-card-sub">${t("Power Score")}: ${rn(snap.greatPowerScore, 1)}/100</div></div>
      <div class="so-card"><div class="so-card-label">${t("Diplomatic Slots")}</div><div class="so-card-val">${snap.diplomaticSlotsUsed} / ${snap.diplomaticSlotsMax}</div><div class="so-card-sub">${snap.activeTreaties.length} ${t("active treaties")}</div></div>
      <div class="so-card"><div class="so-card-label">${t("Infamy & Aggression")}</div><div class="so-card-val">${rn(snap.infamy, 1)}</div><div class="so-card-sub">${t("Decays during peace")}</div></div>
      <div class="so-card"><div class="so-card-label">${t("War Exhaustion")}</div><div class="so-card-val">${rn(snap.warExhaustion, 1)}%</div><div class="so-card-sub">${t("Rises in active wars")}</div></div>
    </div>

    ${renderActionDesk(d, deps)}
    ${renderActiveTreatiesSection(d, formatPrice)}

    <div class="so-rel-bar">${pillsHtml}</div>
    ${deps.renderSearchToolbar("diplomacy", t("Filter states, relations, or trade pacts..."), `<div class="so-export-group"><button type="button" data-action="openTradeDiplomacy" data-tab="pacts">${t("Trade Diplomacy")}</button><button type="button" data-action="openDiplomacyEditor">${t("Diplomacy Editor")}</button></div>${deps.renderExportButtons()}`)}
    <div class="so-section" data-filter-group="diplomacy" data-filter-id="diplomacy-list">
      <div class="so-section-head">
        <h4>${t("Diplomatic Relations")}</h4>
        <span class="so-count" data-filter-count="diplomacy-list">${visibleInitial} / ${d.diplomacy.rows.length}</span>
      </div>
      <div class="so-table-wrap">
        <table class="so-table" data-sort-table="diplomacy-list">
          <thead><tr>
            ${deps.renderSortTh("diplomacy-list", 0, "text", t("State"))}
            ${deps.renderSortTh("diplomacy-list", 1, "num", t("Relation"))}
            ${deps.renderSortTh("diplomacy-list", 2, "num", t("Opinion"), "right")}
            ${deps.renderSortTh("diplomacy-list", 3, "text", t("Treaties"))}
            ${deps.renderSortTh("diplomacy-list", 4, "text", t("Trade"))}
            ${deps.renderSortTh("diplomacy-list", 5, "num", t("Cultural Kinship"))}
            ${deps.renderSortTh("diplomacy-list", 6, "num", t("Population"), "right")}
            ${deps.renderSortTh("diplomacy-list", 7, "num", t("GDP"), "right")}
            ${deps.renderSortTh("diplomacy-list", 8, "num", t("Troops"), "right")}
          </tr></thead>
          <tbody>${rowsHtml || `<tr><td colspan="9" class="so-muted">${t("No other states on the map")}</td></tr>`}</tbody>
        </table>
      </div>
      <div class="so-empty-filter" hidden>${t("No diplomatic relations match the filter")}</div>
    </div>

    ${renderDiplomacyChronicle(d)}`;
}
