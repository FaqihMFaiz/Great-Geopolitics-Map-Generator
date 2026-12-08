import {
  CABINET_ROLE_CATALOG,
  CONSTITUTION_PILLARS,
  CULTURAL_POLICY_CATALOG,
  CULTURAL_POLICY_IDS,
  ESTATE_CATALOG,
  ESTATE_IDS,
  PRIVILEGE_CATALOG,
  PRIVILEGE_IDS,
  RULER_TRAIT_CATALOG,
  SUCCESSION_LAW_CATALOG,
  SUCCESSION_LAW_IDS
} from "@/data/politics";
import { Politics } from "@/model/political/politics";
import type { Constitution, PoliticalEditMode, PoliticsSnapshot, PrivilegeId, ReformPreview } from "@/types/politics";
import { t } from "@/utils/i18n";
import { rn } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";
import type { StateDossier } from "./state-overview";

function renderDeltaBadge(label: string, delta: number, unit = "", invertGood = false): string {
  const rounded = rn(delta, Math.abs(delta) < 1 && delta !== 0 ? 1 : 0);
  const sign = rounded > 0 ? "+" : "";
  const isGood = invertGood ? rounded < 0 : rounded > 0;
  const cls = rounded === 0 ? "neutral" : isGood ? "pos" : "neg";
  return `<span class="so-pol-delta ${cls}">${escapeHtml(label)} ${sign}${rounded}${unit}</span>`;
}

function formatDurationMonths(months: number): string {
  const m = Math.max(0, Math.round(months));
  const y = Math.floor(m / 12);
  const rem = m % 12;
  if (y && rem) return `${y}y ${rem}m`;
  if (y) return `${y}y`;
  return `${rem}m`;
}

function renderLeadershipSection(snap: PoliticsSnapshot): string {
  const { ruler, heir, successionLaw, nextElectionMonths, successionCrisis, sharedDynastyStates } = snap;
  const traitBadges = ruler.traits
    .map(tid => {
      const tr = RULER_TRAIT_CATALOG[tid];
      if (!tr) return "";
      const cls = tr.tone === "pos" ? "accent" : tr.tone === "neg" ? "warn" : "";
      return `<span class="so-badge ${cls}" data-tip="${escapeHtml(tr.description())}">${escapeHtml(tr.label())}</span>`;
    })
    .join(" ");

  const regencyBanner = ruler.inRegency
    ? `<div class="so-pol-alert warn">${t(
        "Regency Council active ({{regent}}) until ruler reaches age 16 (-6 Legitimacy)",
        {
          regent: ruler.regentName || t("Council")
        }
      )}</div>`
    : "";

  const crisisBanner = successionCrisis?.active
    ? `<div class="so-pol-alert crisis">${t(
        "Succession Crisis: Claimant {{claimant}} ({{estate}}) challenges the throne — {{rem}} remaining (-{{drag}} Legitimacy)",
        {
          claimant: successionCrisis.claimantName,
          estate: ESTATE_CATALOG[successionCrisis.claimantEstate]?.shortLabel() || successionCrisis.claimantEstate,
          rem: formatDurationMonths(successionCrisis.monthsRemaining),
          drag: successionCrisis.legitimacyDrag
        }
      )}</div>`
    : "";

  const lawOptions = SUCCESSION_LAW_IDS.map(id => {
    const def = SUCCESSION_LAW_CATALOG[id];
    return `<option value="${id}"${id === successionLaw ? " selected" : ""}>${escapeHtml(def.label())}</option>`;
  }).join("");

  const heirOrElectionHtml = heir
    ? `<span><b>${escapeHtml(heir.name)}</b> · ${t("Age")} ${Math.floor(heir.age)} · ${t("Claim")} ${heir.claimStrength}%</span>`
    : nextElectionMonths !== null
      ? `<span>${t("Next Election in")} <b>${formatDurationMonths(nextElectionMonths)}</b></span>`
      : `<span class="so-muted">${escapeHtml(SUCCESSION_LAW_CATALOG[successionLaw].description())}</span>`;

  const dynastyLinksHtml = sharedDynastyStates.length
    ? `<div class="so-pol-dynasty-links">
        <span class="so-muted">${t("Shared House {{dynasty}}:", { dynasty: ruler.dynasty })}</span>
        ${sharedDynastyStates
          .map(
            link =>
              `<button type="button" class="so-pill so-link-btn" data-action="inspectState" data-id="${link.stateId}"><span class="so-swatch" style="background:${escapeHtml(link.color)}"></span>${escapeHtml(link.name)} (${escapeHtml(link.relation)})</button>`
          )
          .join(" ")}
      </div>`
    : "";

  return /* html */ `
    <div class="so-panel">
      <div class="so-section-head">
        <h4>${t("Head of State, Dynasty & Succession")}</h4>
        <span class="so-badge accent">${t("House {{dynasty}}", { dynasty: ruler.dynasty })}</span>
      </div>
      ${crisisBanner}${regencyBanner}
      <div class="so-pol-ruler-grid">
        <div class="so-pol-ruler-main">
          <div class="so-pol-ruler-name">${escapeHtml(ruler.title)} <b>${escapeHtml(ruler.name)}</b></div>
          <div class="so-card-note">${t("Age")} ${Math.floor(ruler.age)} · ${t("Tenure")} ${formatDurationMonths(ruler.tenureMonths)}</div>
          <div class="so-pol-traits">${traitBadges || `<span class="so-muted">${t("No notable traits")}</span>`}</div>
        </div>
        <div class="so-pol-succession-box">
          <label class="so-pol-pillar" data-tip="${escapeHtml(SUCCESSION_LAW_CATALOG[successionLaw].description())}">
            <span>${t("Succession / Mandate Law")}</span>
            <select data-politics-succession>${lawOptions}</select>
          </label>
          <div class="so-pol-heir-line">
            <span class="so-muted">${heir ? t("Heir Apparent:") : nextElectionMonths !== null ? t("Electoral Term:") : t("Order:")}</span>
            ${heirOrElectionHtml}
          </div>
        </div>
      </div>
      ${dynastyLinksHtml}
    </div>`;
}

function renderCabinetSection(snap: PoliticsSnapshot): string {
  const rows = snap.cabinet
    .map(m => {
      const roleDef = CABINET_ROLE_CATALOG[m.role];
      const estDef = ESTATE_CATALOG[m.estate];
      const stars = "★".repeat(m.skill) + "☆".repeat(Math.max(0, 5 - m.skill));
      const estateOpts = ESTATE_IDS.map(
        eid =>
          `<option value="${eid}"${eid === m.estate ? " selected" : ""}>${escapeHtml(ESTATE_CATALOG[eid].shortLabel())}</option>`
      ).join("");
      return `<tr>
        <td><b>${escapeHtml(roleDef.label())}</b><div class="so-card-note">${escapeHtml(roleDef.effectSummary(m.skill))}</div></td>
        <td>${escapeHtml(m.name)} <span class="so-muted">(${Math.floor(m.age)})</span></td>
        <td data-tip="${t("Minister competence scale (1–5)")}"><span class="so-badge accent">${stars}</span></td>
        <td>
          <select class="so-pol-cabinet-select" data-cabinet-role="${m.role}" data-tip="${t("Appoint minister from an Estate (+4 Clout, +6 Approval)")}" style="border-left: 3px solid ${estDef.color}">
            ${estateOpts}
          </select>
        </td>
      </tr>`;
    })
    .join("");

  return /* html */ `
    <div class="so-panel">
      <div class="so-section-head">
        <h4>${t("Cabinet & Key Ministers")}</h4>
        <span class="so-muted">${t("Appointing a minister boosts their Estate's Clout (+4) & Approval (+6)")}</span>
      </div>
      <div class="so-table-wrap">
        <table class="so-table">
          <thead><tr>
            <th>${t("Office")}</th>
            <th>${t("Minister")}</th>
            <th>${t("Skill")}</th>
            <th>${t("Aligned Estate")}</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>`;
}

function renderParliamentHemicycle(snapshot: PoliticsSnapshot): string {
  const { parliament } = snapshot;
  if (!parliament.isElected || !parliament.parties.length) {
    const barSegs = snapshot.estates
      .map(
        e =>
          `<div style="width: ${e.clout}%; background: ${e.color}" data-tip="${escapeHtml(e.label)}: ${e.clout}%"></div>`
      )
      .join("");
    const legend = snapshot.estates
      .map(
        e =>
          `<span><span class="so-swatch" style="background:${e.color}"></span>${escapeHtml(e.shortLabel)} <b>${e.clout}%</b></span>`
      )
      .join("");
    return /* html */ `
      <div class="so-panel">
        <div class="so-section-head">
          <h4>${t("Council & Balance of Estates")}</h4>
          <span class="so-badge">${escapeHtml(parliament.chamberLabel)}</span>
        </div>
        <div class="so-notice">${t("No elected parliament under the current legislature. Power flows through Estate Clout:")}</div>
        <div class="so-stack">${barSegs}</div>
        <div class="so-legend">${legend}</div>
      </div>`;
  }

  // 100 seats arranged across 5 concentric semicircular rows (12, 16, 20, 24, 28 seats)
  const rowCounts = [12, 16, 20, 24, 28];
  const radii = [42, 55, 68, 81, 94];
  const seats: { x: number; y: number; angle: number }[] = [];
  for (let r = 0; r < rowCounts.length; r++) {
    const count = rowCounts[r];
    const radius = radii[r];
    for (let k = 0; k < count; k++) {
      const frac = count > 1 ? k / (count - 1) : 0.5;
      const angle = Math.PI * (1 - frac); // left (PI) to right (0)
      seats.push({
        x: 115 + Math.cos(angle) * radius,
        y: 112 - Math.sin(angle) * radius,
        angle
      });
    }
  }
  seats.sort((a, b) => b.angle - a.angle);

  const seatColors: { color: string; label: string }[] = [];
  for (const party of parliament.parties) {
    for (let i = 0; i < party.seats; i++) {
      seatColors.push({ color: party.color, label: `${party.label} (${party.seats})` });
    }
  }

  const circles = seats
    .map((pt, idx) => {
      const info = seatColors[idx] ?? { color: "#999", label: "" };
      return `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4.1" fill="${escapeHtml(info.color)}"><title>${escapeHtml(info.label)}</title></circle>`;
    })
    .join("");

  const partyLegend = parliament.parties
    .map(
      p => `<div class="so-pol-party-row">
        <span class="so-donut-legend-name"><span class="so-swatch" style="background:${p.color}"></span>${escapeHtml(p.label)}</span>
        <span class="so-pol-party-right">
          <b>${p.seats}</b>
          <span class="so-badge ${p.inCoalition ? "accent" : ""}">${p.inCoalition ? t("Coalition") : t("Opposition")}</span>
        </span>
      </div>`
    )
    .join("");

  return /* html */ `
    <div class="so-panel">
      <div class="so-section-head">
        <h4>${t("Parliamentary Chamber")}</h4>
        <span class="so-badge accent">${escapeHtml(parliament.chamberLabel)} · ${t("Coalition")}: ${parliament.coalitionSeats}/100</span>
      </div>
      <div class="so-pol-hemicycle-wrap">
        <svg class="so-pol-hemicycle" viewBox="0 0 230 124" role="img" aria-label="${t("Parliamentary Seats")}">
          ${circles}
          <text x="115" y="102" text-anchor="middle" class="so-donut-center-val">${parliament.coalitionSeats}/100</text>
          <text x="115" y="114" text-anchor="middle" class="so-donut-center-sub">${t("Ruling Coalition")}</text>
        </svg>
        <div class="so-pol-party-list">${partyLegend}</div>
      </div>
    </div>`;
}

function renderUnrestSection(snap: PoliticsSnapshot, filterQuery: string): string {
  const policyOptions = CULTURAL_POLICY_IDS.map(id => {
    const def = CULTURAL_POLICY_CATALOG[id];
    return `<option value="${id}"${id === snap.culturalPolicy ? " selected" : ""}>${escapeHtml(def.label())}</option>`;
  }).join("");
  const policyDef = CULTURAL_POLICY_CATALOG[snap.culturalPolicy];

  const crisisBanner = snap.activeCrisis
    ? `<div class="so-pol-alert crisis" style="display:flex;justify-content:space-between;align-items:center;gap:0.5em;flex-wrap:wrap">
        <span>${t("Active Crisis: {{label}} — {{rem}} remaining (-{{drag}} Legitimacy)", {
          label: snap.activeCrisis.label,
          rem: formatDurationMonths(snap.activeCrisis.monthsRemaining),
          drag: snap.activeCrisis.legitimacyDrag
        })}</span>
        <button type="button" data-action="resolvePoliticalCrisis">${t("Concede & Stabilize")}</button>
      </div>`
    : "";

  const q = filterQuery.trim().toLowerCase();
  const rows = snap.provinceUnrest
    .map(p => {
      const kinText =
        p.kinshipTier === 0
          ? t("Same culture")
          : p.kinshipTier === 1
            ? t("Close kin")
            : p.kinshipTier === 2
              ? t("Same clade")
              : t("Foreign");
      const kinCls = p.kinshipTier === -1 ? "warn" : p.kinshipTier === 0 ? "accent" : "";
      const unrestCls = p.unrest >= 60 ? "warn" : p.unrest < 30 ? "accent" : "";
      const sepColor = p.separatism >= 70 ? "#c9332b" : p.separatism >= 35 ? "#c97b36" : "#4a7ac0";
      const hay = `${p.name} ${p.majorityCultureName} ${kinText} ${p.drivers.join(" ")}`.toLowerCase();
      const hidden = q && !hay.includes(q) ? " hidden" : "";
      const nameHtml =
        p.x !== undefined && p.y !== undefined
          ? `<button type="button" class="so-link-btn" data-action="zoomPoint" data-x="${p.x}" data-y="${p.y}" data-scale="5"><span class="so-swatch" style="background:${escapeHtml(p.color)}"></span><b>${escapeHtml(p.name)}</b></button>`
          : `<span class="so-swatch" style="background:${escapeHtml(p.color)}"></span><b>${escapeHtml(p.name)}</b>`;

      const statusBtn = p.isCapitalProvince
        ? `<span class="so-badge accent">${t("Crown Core")} · 0%</span>`
        : `<button type="button" class="so-mini-btn" data-action="toggleProvinceAutonomy" data-id="${p.provinceId}" data-tip="${t("Toggle Core vs Autonomous provincial charter")}">${escapeHtml(p.statusLabel || (p.autonomous ? t("Autonomous") : t("Core")))} · ${p.autonomy ?? (p.autonomous ? 60 : 0)}%</button>`;
      const actionBtn =
        !p.isCapitalProvince && p.separatism > 0
          ? `<button type="button" class="so-mini-btn" data-action="suppressUnrest" data-id="${p.provinceId}" data-tip="${t("Dispatch garrison to cut separatism by 25%")}">${t("Suppress")}</button>`
          : "";

      return `<tr data-search="${escapeHtml(hay)}"${hidden}>
        <td data-sort-val="${escapeHtml(p.name)}">${nameHtml}</td>
        <td data-sort-val="${escapeHtml(p.majorityCultureName)}">${escapeHtml(p.majorityCultureName)} <span class="so-badge ${kinCls}">${kinText}</span></td>
        <td data-sort-val="${p.autonomous ? 1 : 0}">${statusBtn}</td>
        <td class="right" data-sort-val="${p.unrest}"><span class="so-badge ${unrestCls}">${p.unrest}/100</span></td>
        <td data-sort-val="${p.separatism}">
          <div class="so-bar-cell">
            <div class="so-bar"><div class="so-bar-fill" style="width:${p.separatism}%; background:${sepColor}"></div></div>
            <span>${p.separatism}%</span>
          </div>
        </td>
        <td data-sort-val="${escapeHtml(p.drivers.join(" "))}">${p.drivers.length ? escapeHtml(p.drivers.join(" · ")) : `<span class="so-muted">${t("Calm")}</span>`}</td>
        <td class="right">${actionBtn}</td>
      </tr>`;
    })
    .join("");

  return /* html */ `
    <div class="so-section" data-filter-group="politics" data-filter-id="politics-unrest">
      <div class="so-section-head">
        <h4>${t("Cultural Integration Policy & Provincial Unrest")}</h4>
        <div class="so-subtabs" style="align-items:center">
          <label class="so-pol-pillar" style="flex-direction:row;align-items:center;gap:0.4em" data-tip="${escapeHtml(policyDef.description())}">
            <span>${t("Cultural Policy")}:</span>
            <select data-politics-cultural-policy style="width:auto">${policyOptions}</select>
          </label>
          <span class="so-badge">${t("Avg Unrest")}: ${snap.avgUnrest} · ${t("Max Separatism")}: ${snap.maxSeparatism}%</span>
        </div>
      </div>
      ${crisisBanner}
      <div class="so-table-wrap">
        <table class="so-table" data-sort-table="politics-unrest">
          <thead><tr>
            <th>${t("Province")}</th>
            <th>${t("Majority Culture")}</th>
            <th>${t("Status")}</th>
            <th class="right">${t("Unrest")}</th>
            <th>${t("Separatism")}</th>
            <th>${t("Key Drivers")}</th>
            <th class="right"></th>
          </tr></thead>
          <tbody>${rows || `<tr><td colspan="7" class="so-muted">${t("No provinces registered")}</td></tr>`}</tbody>
        </table>
      </div>
    </div>`;
}

export function renderPoliticsTab(
  d: StateDossier,
  draft: { constitution: Constitution; privileges: PrivilegeId[] } | null,
  editMode: PoliticalEditMode,
  filterQuery: string,
  exportButtonsHtml: string
): string {
  const { stateId, state } = d;
  const current = Politics.analyze(stateId);
  if (!current) {
    return `<div class="so-notice">${t("No political simulation data available for this state.")}</div>`;
  }

  const draftConst = draft?.constitution ?? current.constitution;
  const draftPrivs = draft?.privileges ?? current.privileges;

  const hasChanges =
    CONSTITUTION_PILLARS.some(p => draftConst[p.key] !== current.constitution[p.key]) ||
    PRIVILEGE_IDS.some(id => draftPrivs.includes(id) !== current.privileges.includes(id));

  const preview: ReformPreview | null = hasChanges
    ? Politics.previewReform(stateId, draftConst, draftPrivs, editMode)
    : null;
  const viewSnap = preview ? preview.projected : current;

  const legTone = viewSnap.legitimacy.total >= 60 ? "pos" : viewSnap.legitimacy.total < 40 ? "neg" : "neutral";
  const adminNote =
    viewSnap.admin.overextension > 0
      ? `${t("Overextended")} (+${viewSnap.admin.corruptionPenalty}% ${t("graft")})`
      : `${t("Adequate")} (${viewSnap.admin.ratio}×)`;
  const stabText = d.stability !== null ? `${rn(d.stability * 100)}%` : "—";
  const leadLabel =
    viewSnap.parliament.isElected && viewSnap.parliament.parties.length
      ? viewSnap.parliament.parties[0].label
      : viewSnap.dominantEstate.label;
  const leadNote =
    viewSnap.parliament.isElected && viewSnap.parliament.parties.length
      ? `${viewSnap.parliament.parties[0].seats} ${t("seats")}`
      : `${viewSnap.dominantEstate.clout}% ${t("clout")}`;

  const pillarSelects = CONSTITUTION_PILLARS.map(({ key, label, options }) => {
    const selectedId = draftConst[key];
    const selectedOpt = options.find(o => o.id === selectedId) ?? options[0];
    const optsHtml = options
      .map(o => `<option value="${o.id}"${o.id === selectedId ? " selected" : ""}>${escapeHtml(o.label())}</option>`)
      .join("");
    return `<label class="so-pol-pillar" data-tip="${escapeHtml(selectedOpt.description())}">
      <span>${escapeHtml(label())}</span>
      <select data-politics-pillar="${key}">${optsHtml}</select>
    </label>`;
  }).join("");

  const previewBar = preview
    ? /* html */ `
      <div class="so-pol-preview">
        <div class="so-pol-preview-head">
          <b>${t("What-If Reform Preview")}</b>
          <span class="so-badge ${preview.transitionPenalty > 0 ? "warn" : "accent"}">
            ${
              preview.transitionPenalty > 0
                ? t("Reform penalty: -{{pts}} Legitimacy", { pts: preview.transitionPenalty })
                : t("Instant edit (no turmoil)")
            }
          </span>
        </div>
        <div class="so-pol-delta-row">
          ${renderDeltaBadge(t("Legitimacy"), preview.deltas.legitimacy)}
          ${renderDeltaBadge(t("Stability"), preview.deltas.stability, "%")}
          ${renderDeltaBadge(t("Corruption"), preview.deltas.corruption, "%", true)}
          ${renderDeltaBadge(t("Tax Yield"), preview.deltas.taxYieldPct, "%")}
          ${renderDeltaBadge(t("Avg Approval"), preview.deltas.avgApproval)}
          ${renderDeltaBadge(t("Admin Ratio"), preview.deltas.adminRatio, "×")}
        </div>
        <div class="so-pol-preview-actions">
          <button type="button" class="so-tab active" data-action="commitPoliticalReform">
            ${editMode === "reform" ? t("Enact Reform") : t("Apply Instant Edit")}
          </button>
          <button type="button" data-action="resetPoliticalDraft">${t("Reset Draft")}</button>
        </div>
      </div>`
    : "";

  const q = filterQuery.trim().toLowerCase();
  const estateRows = viewSnap.estates
    .map(est => {
      const priv = PRIVILEGE_CATALOG[est.privilegeId];
      const delta = preview?.deltas.estates[est.id];
      const cloutDelta =
        delta && delta.clout !== 0
          ? ` <span class="so-pol-mini-delta">(${delta.clout > 0 ? "+" : ""}${delta.clout})</span>`
          : "";
      const appDelta =
        delta && delta.approval !== 0
          ? ` <span class="so-pol-mini-delta">(${delta.approval > 0 ? "+" : ""}${delta.approval})</span>`
          : "";
      const appClass = est.approval >= 65 ? "accent" : est.approval < 40 ? "warn" : "";
      const driversHtml = est.drivers.length
        ? escapeHtml(est.drivers.join(" · "))
        : `<span class="so-muted">${t("Balanced")}</span>`;
      const hay = `${est.label} ${priv.label()} ${est.drivers.join(" ")}`.toLowerCase();
      const hidden = q && !hay.includes(q) ? " hidden" : "";
      return `<tr data-search="${escapeHtml(hay)}"${hidden}>
        <td data-sort-val="${escapeHtml(est.label)}">
          <span class="so-swatch" style="background:${est.color}"></span><b>${escapeHtml(est.label)}</b>
        </td>
        <td data-sort-val="${est.clout}">
          <div class="so-bar-cell">
            <div class="so-bar"><div class="so-bar-fill" style="width:${Math.min(100, est.clout)}%; background:${est.color}"></div></div>
            <span>${est.clout}%${cloutDelta}</span>
          </div>
        </td>
        <td class="right" data-sort-val="${est.approval}">
          <span class="so-badge ${appClass}">${est.approval}/100${appDelta}</span>
        </td>
        <td data-sort-val="${escapeHtml(driversHtml)}">${driversHtml}</td>
        <td data-sort-val="${est.privilegeActive ? 1 : 0}">
          <label class="so-pol-priv-toggle" data-tip="${escapeHtml(priv.description())}">
            <input type="checkbox" data-politics-privilege="${est.privilegeId}"${est.privilegeActive ? " checked" : ""} />
            <span>${escapeHtml(priv.label())}</span>
          </label>
        </td>
      </tr>`;
    })
    .join("");

  const demandCount = state.politics?.lawDemands?.length ?? 0;
  const demandBanner = demandCount
    ? `<div class="so-pol-alert warn" style="display:flex;justify-content:space-between;align-items:center;gap:0.5em;flex-wrap:wrap;margin-bottom:0.6em">
        <span>${t("Active Statutory Reform Demands: {{count}} Estate demand(s) adding provincial unrest", { count: demandCount })}</span>
        <button type="button" data-action="switchLawsTab">${t("Review in Laws Tab")}</button>
      </div>`
    : "";

  return /* html */ `
    ${demandBanner}
    <div class="so-toolbar">
      <label class="so-search-wrap">
        <span>${t("Filter")}:</span>
        <input type="search" class="so-search" data-search-scope="politics" value="${escapeHtml(filterQuery)}" placeholder="${t("Filter estates, privileges, or drivers...")}" />
      </label>
      <div class="so-actions-bar">
        <button type="button" data-action="openStabilityOverview">${t("Stability Breakdown")}</button>
        ${exportButtonsHtml}
      </div>
    </div>

    <div class="so-cards">
      <div class="so-card">
        <div class="so-card-label">${t("Emergent Regime")}</div>
        <div class="so-card-value">${escapeHtml(viewSnap.regimeLabel)}</div>
        <div class="so-card-note">${escapeHtml(state.formName || state.form || "—")} · ${escapeHtml(viewSnap.stateForm)}</div>
      </div>
      <div class="so-card">
        <div class="so-card-label">${t("Legitimacy")}</div>
        <div class="so-card-value so-pol-leg-${legTone}">${viewSnap.legitimacy.total}/100</div>
        <div class="so-card-note">${escapeHtml(viewSnap.legitimacy.label)}</div>
      </div>
      <div class="so-card">
        <div class="so-card-label">${t("Admin Capacity")}</div>
        <div class="so-card-value">${viewSnap.admin.capacity} / ${viewSnap.admin.sprawl}</div>
        <div class="so-card-note">${escapeHtml(adminNote)}</div>
      </div>
      <div class="so-card">
        <div class="so-card-label">${t("Stability")}</div>
        <div class="so-card-value">${stabText}</div>
        <div class="so-card-note">${t("Tax efficiency")}: ${rn(viewSnap.taxEfficiency * 100)}%</div>
      </div>
      <div class="so-card">
        <div class="so-card-label">${viewSnap.parliament.isElected ? t("Leading Party") : t("Dominant Estate")}</div>
        <div class="so-card-value">${escapeHtml(leadLabel)}</div>
        <div class="so-card-note">${escapeHtml(leadNote)}</div>
      </div>
    </div>

    ${renderLeadershipSection(viewSnap)}

    <div class="so-panel">
      <div class="so-section-head">
        <h4>${t("Modular Constitution Builder")}</h4>
        <div class="so-subtabs">
          <button type="button" class="so-subtab ${editMode === "reform" ? "active" : ""}" data-action="setPoliticalEditMode" data-mode="reform" data-tip="${t("Edits incur legitimacy turmoil proportional to reform scope")}">${t("Reform Mode")}</button>
          <button type="button" class="so-subtab ${editMode === "instant" ? "active" : ""}" data-action="setPoliticalEditMode" data-mode="instant" data-tip="${t("Worldbuilder sandbox mode: apply constitution with zero transition penalty")}">${t("Instant Edit")}</button>
        </div>
      </div>
      <div class="so-pol-pillars-grid">${pillarSelects}</div>
      ${previewBar}
    </div>

    ${renderParliamentHemicycle(viewSnap)}

    ${renderCabinetSection(viewSnap)}

    ${renderUnrestSection(viewSnap, filterQuery)}

    <div class="so-section" data-filter-group="politics" data-filter-id="politics-estates">
      <div class="so-section-head">
        <h4>${t("Economic Estates & Privileges")}</h4>
        <span class="so-count" data-filter-count="politics-estates">${viewSnap.estates.length} / ${viewSnap.estates.length}</span>
      </div>
      <div class="so-table-wrap">
        <table class="so-table" data-sort-table="politics-estates">
          <thead><tr>
            <th>${t("Estate")}</th>
            <th>${t("Clout")}</th>
            <th class="right">${t("Approval")}</th>
            <th>${t("Key Drivers")}</th>
            <th>${t("Active Charter / Privilege")}</th>
          </tr></thead>
          <tbody>${estateRows}</tbody>
        </table>
      </div>
      <div class="so-empty-filter" hidden>${t("No estates match the filter")}</div>
    </div>

    <div class="so-two-col">
      <div class="so-panel">
        <div class="so-section-head"><h4>${t("Legitimacy Breakdown")}</h4></div>
        <div class="so-kv"><span>${t("Institutional Base")}</span><b>+${viewSnap.legitimacy.base}</b></div>
        <div class="so-kv"><span>${t("Regime Pillar")}</span><b>${viewSnap.legitimacy.regimePillar >= 0 ? "+" : ""}${viewSnap.legitimacy.regimePillar}</b></div>
        <div class="so-kv"><span>${t("Faction Support")}</span><b>${viewSnap.legitimacy.factionSupport >= 0 ? "+" : ""}${viewSnap.legitimacy.factionSupport}</b></div>
        <div class="so-kv"><span>${t("Estate Privileges")}</span><b>${viewSnap.legitimacy.privilegeBonus >= 0 ? "+" : ""}${viewSnap.legitimacy.privilegeBonus}</b></div>
        <div class="so-kv"><span>${t("Leadership & Cabinet")}</span><b>${viewSnap.legitimacy.leadershipBonus >= 0 ? "+" : ""}${viewSnap.legitimacy.leadershipBonus}</b></div>
        <div class="so-kv"><span>${t("Statutory Laws")}</span><b>${viewSnap.legitimacy.lawBonus >= 0 ? "+" : ""}${viewSnap.legitimacy.lawBonus}</b></div>
        <div class="so-kv"><span>${t("Regency / Succession Crisis")}</span><b>-${viewSnap.legitimacy.crisisPenalty}</b></div>
        <div class="so-kv"><span>${t("Transition Penalty")}</span><b>-${viewSnap.legitimacy.reformPenalty}</b></div>
        <div class="so-kv total"><span>${t("Total Legitimacy")}</span><b>${viewSnap.legitimacy.total}/100 (${escapeHtml(viewSnap.legitimacy.label)})</b></div>
      </div>
      <div class="so-panel">
        <div class="so-section-head"><h4>${t("Governance & Administrative Metrics")}</h4></div>
        <div class="so-kv"><span>${t("Admin Capacity vs. Sprawl")}</span><b>${viewSnap.admin.capacity} / ${viewSnap.admin.sprawl} (${viewSnap.admin.ratio}×)</b></div>
        <div class="so-kv"><span>${t("Laws Admin Cap Bonus")}</span><b>${viewSnap.admin.lawCapBonus >= 0 ? "+" : ""}${viewSnap.admin.lawCapBonus}</b></div>
        <div class="so-kv"><span>${t("Overextension Corruption")}</span><b>+${viewSnap.admin.corruptionPenalty}%</b></div>
        <div class="so-kv"><span>${t("Constitution Corruption Mod")}</span><b>${viewSnap.corruptionModifier >= 0 ? "+" : ""}${viewSnap.corruptionModifier}%</b></div>
        <div class="so-kv"><span>${t("Laws Corruption Mod")}</span><b>${viewSnap.lawCorruptionMod >= 0 ? "+" : ""}${viewSnap.lawCorruptionMod}%</b></div>
        <div class="so-kv"><span>${t("Remoteness Multiplier")}</span><b>${viewSnap.admin.remotenessMultiplier}×</b></div>
        <div class="so-kv"><span>${t("Tax Collection Efficiency")}</span><b>${rn(viewSnap.taxEfficiency * 100)}%</b></div>
        <div class="so-kv"><span>${t("Court Cost Multiplier")}</span><b>${rn(viewSnap.courtCostMultiplier * 100)}%</b></div>
      </div>
    </div>
    ${
      viewSnap.recentEvents.length
        ? `<div class="so-panel">
            <div class="so-section-head"><h4>${t("Recent Succession & Electoral Events")}</h4></div>
            ${viewSnap.recentEvents
              .map(
                ev =>
                  `<div class="so-kv"><span><b>[Cycle ${ev.cycle}]</b> ${escapeHtml(ev.headline)}</span><span class="so-muted">${escapeHtml(ev.detail)}</span></div>`
              )
              .join("")}
          </div>`
        : ""
    }`;
}
