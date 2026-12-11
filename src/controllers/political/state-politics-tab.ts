import {
  CABINET_ROLE_CATALOG,
  CABINET_ROLE_IDS,
  CONSTITUTION_PILLARS,
  CULTURAL_POLICY_CATALOG,
  CULTURAL_POLICY_IDS,
  ESTATE_CATALOG,
  ESTATE_IDS,
  getEstatePrivileges,
  INSTITUTION_CATALOG,
  INSTITUTION_IDS,
  MARTIAL_DECREE_CATALOG,
  MARTIAL_DECREE_IDS,
  MAX_INSTITUTION_TIER,
  MAX_PRIVILEGES_PER_ESTATE,
  MAX_TOTAL_PRIVILEGES,
  MINISTER_TRAIT_CATALOG,
  PARTY_CATALOG,
  PRIVILEGE_IDS,
  RELIGIOUS_DECREE_CATALOG,
  RELIGIOUS_DECREE_IDS,
  RULER_TRAIT_CATALOG,
  SUCCESSION_LAW_CATALOG,
  SUCCESSION_LAW_IDS
} from "@/data/politics";
import { getInstitutionUpgradeCost } from "@/model/political/institutions";
import { hasParliamentaryExecutive } from "@/model/political/leadership";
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

function renderMeter(label: string, value: number, color = "#4a7ac0"): string {
  const pct = Math.round(Math.max(0, Math.min(100, value)));
  return `<div class="so-pol-meter-row">
    <div style="display:flex;justify-content:space-between;font-size:0.84em;margin-bottom:0.18em">
      <span>${escapeHtml(label)}</span><b>${pct}%</b>
    </div>
    <div class="so-bar"><div class="so-bar-fill" style="width:${pct}%; background:${color}"></div></div>
  </div>`;
}

function formatChronicleCause(cause: string): string {
  if (cause === "natural") return t("Natural Death");
  if (cause === "assassinated") return t("Assassinated");
  if (cause === "deposed") return t("Deposed");
  if (cause === "voted_out") return t("Voted Out");
  if (cause === "abdicated") return t("Abdicated");
  if (cause === "lost_confidence") return t("Lost Confidence");
  return t("Term Ended");
}

function renderLeadershipSection(d: StateDossier, snap: PoliticsSnapshot): string {
  const {
    ruler,
    heir,
    headOfGovernment,
    successionLaw,
    nextElectionMonths,
    successionCrisis,
    sharedDynastyStates,
    rulerChronicle
  } = snap;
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
        { regent: ruler.regentName || t("Council") }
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

  const headGovHtml = headOfGovernment
    ? `<div class="so-pol-hog-box">
        <div class="so-card-label">${t("Head of Government")}</div>
        <div><b>${escapeHtml(headOfGovernment.title)} ${escapeHtml(headOfGovernment.name)}</b> (${Math.floor(headOfGovernment.age)})</div>
        <div class="so-card-note">
          <span class="so-badge accent">${escapeHtml(PARTY_CATALOG[headOfGovernment.partyId]?.label() || headOfGovernment.partyId)}</span>
          · ${t("Confidence")}: <b>${Math.round(headOfGovernment.confidence)}%</b>
        </div>
      </div>`
    : "";

  const candidateMonarchies = (pack?.states ?? []).filter(
    s => s?.i && !s.removed && s.i !== d.stateId && s.form === "Monarchy"
  );
  const marriageControls =
    candidateMonarchies.length && (d.state.form === "Monarchy" || Politics.getEditMode() === "instant")
      ? `<select class="so-pol-cabinet-select" data-marriage-target aria-label="${t("Marriage Partner")}">
          ${candidateMonarchies
            .slice(0, 30)
            .map(s => `<option value="${s.i}">${escapeHtml(s.fullName || s.name)}</option>`)
            .join("")}
        </select>
        <button type="button" class="so-mini-btn" data-action="arrangeDynasticMarriage">${t("Arrange Marriage")}</button>`
      : "";

  const heirButtons = SUCCESSION_LAW_CATALOG[successionLaw]?.usesHeir
    ? `<button type="button" class="so-mini-btn" data-action="designateHeir">${t("Designate Heir")}</button>
       <button type="button" class="so-mini-btn" data-action="disinheritHeir">${t("Disinherit Heir")}</button>`
    : "";

  const abdicateBtn = !SUCCESSION_LAW_CATALOG[successionLaw]?.usesElections
    ? `<button type="button" class="so-mini-btn" data-action="abdicateRuler">${t("Abdicate")}</button>`
    : "";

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

  const chronicleRows = rulerChronicle
    .slice(0, 8)
    .map(
      entry => `<tr>
        <td><b>${escapeHtml(entry.title)} ${escapeHtml(entry.name)}</b></td>
        <td>${escapeHtml(entry.dynasty)}</td>
        <td class="right">#${entry.startedCycle}–${entry.endedCycle} (${entry.reignYears}y)</td>
        <td><span class="so-badge">${escapeHtml(formatChronicleCause(entry.causeOfEnd))}</span></td>
      </tr>`
    )
    .join("");

  const chronicleHtml = rulerChronicle.length
    ? `<details class="so-pol-chronicle">
        <summary>${t("Ruler & Administration Chronicle")} (${rulerChronicle.length})</summary>
        <div class="so-table-wrap" style="margin-top:0.35em">
          <table class="so-table">
            <thead><tr><th>${t("Leader")}</th><th>${t("House / Party")}</th><th class="right">${t("Term")}</th><th>${t("Outcome")}</th></tr></thead>
            <tbody>${chronicleRows}</tbody>
          </table>
        </div>
      </details>`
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
        ${headGovHtml}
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
      <div class="so-actions-bar" style="margin-top:0.45em;justify-content:flex-start">
        ${abdicateBtn}
        ${heirButtons}
        ${marriageControls}
      </div>
      ${dynastyLinksHtml}
      ${chronicleHtml}
    </div>`;
}

function renderRegimeMechanicsSection(snap: PoliticsSnapshot): string {
  const rs = snap.regimeState;
  const family = snap.regimeFamily;
  const hasParl = hasParliamentaryExecutive(snap.constitution);
  const blocks: string[] = [];

  if (family === "monarchy") {
    const auth = rs.crownAuthority ?? 52;
    blocks.push(/* html */ `
      <div class="so-pol-regime-card">
        ${renderMeter(t("Crown Authority"), auth, auth >= 65 ? "#7a5200" : "#4a7ac0")}
        <div class="so-actions-bar" style="margin-top:0.35em;justify-content:flex-start">
          <button type="button" class="so-mini-btn" data-action="adjustCrownAuthority" data-delta="-10">-10%</button>
          <button type="button" class="so-mini-btn" data-action="adjustCrownAuthority" data-delta="10">+10%</button>
          <span class="so-card-note">${auth >= 65 ? t("+Tax & Admin Cap; strains Nobles") : auth <= 35 ? t("High Noble Voice & Local Calm") : t("Balanced Crown & Estates")}</span>
        </div>
      </div>`);
  }

  if (family === "republic" || hasParl) {
    const ep = rs.emergencyPowers ?? 0;
    const coalSeats = snap.parliament.coalitionSeats;
    blocks.push(/* html */ `
      <div class="so-pol-regime-card">
        ${renderMeter(t("Emergency Executive Powers"), ep, ep >= 65 ? "#c9332b" : "#c97b36")}
        <div class="so-actions-bar" style="margin-top:0.35em;justify-content:flex-start">
          ${hasParl ? `<button type="button" class="so-mini-btn" data-action="callSnapElection">${t("Snap Election")}</button>` : ""}
          ${hasParl ? `<button type="button" class="so-mini-btn" data-action="holdNoConfidenceVote">${t("No Confidence Vote")}</button>` : ""}
          <button type="button" class="so-mini-btn" data-action="toggleEmergencyPowers" data-invoke="1">${t("Invoke Emergency")}</button>
          ${ep > 0 ? `<button type="button" class="so-mini-btn" data-action="toggleEmergencyPowers" data-invoke="0">${t("Scale Back")}</button>` : ""}
          ${hasParl ? `<span class="so-card-note">${t("Coalition")}: ${coalSeats}/100</span>` : ""}
        </div>
      </div>`);
  }

  if (family === "theocracy") {
    const fervor = rs.religiousFervor ?? 64;
    const curDecree = rs.activeReligiousDecree ?? "none";
    const decOpts = RELIGIOUS_DECREE_IDS.map(
      id =>
        `<option value="${id}"${id === curDecree ? " selected" : ""}>${escapeHtml(RELIGIOUS_DECREE_CATALOG[id].label())}</option>`
    ).join("");
    blocks.push(/* html */ `
      <div class="so-pol-regime-card">
        ${renderMeter(t("Religious Fervor & Orthodoxy"), fervor, "#7d5ba6")}
        <div class="so-actions-bar" style="margin-top:0.35em;justify-content:flex-start">
          <select class="so-pol-cabinet-select" data-politics-religious-decree>${decOpts}</select>
          <button type="button" class="so-mini-btn" data-action="conveneClericalConclave">${t("Convene Conclave (20)")}</button>
        </div>
        <div class="so-card-note" style="margin-top:0.25em">${escapeHtml(RELIGIOUS_DECREE_CATALOG[curDecree].description())}</div>
      </div>`);
  }

  if (family === "military") {
    const coh = rs.officerCohesion ?? 68;
    const pres = rs.civilianTransitionPressure ?? 18;
    const curDec = rs.activeMartialDecree ?? "none";
    const decOpts = MARTIAL_DECREE_IDS.map(
      id =>
        `<option value="${id}"${id === curDec ? " selected" : ""}>${escapeHtml(MARTIAL_DECREE_CATALOG[id].label())}</option>`
    ).join("");
    blocks.push(/* html */ `
      <div class="so-pol-regime-card">
        ${renderMeter(t("Officer Corps Cohesion"), coh, coh < 40 ? "#c9332b" : "#3f729b")}
        ${renderMeter(t("Civilian Transition Pressure"), pres, pres >= 65 ? "#c97b36" : "#6c757d")}
        <div class="so-actions-bar" style="margin-top:0.35em;justify-content:flex-start">
          <select class="so-pol-cabinet-select" data-politics-martial-decree>${decOpts}</select>
          <button type="button" class="so-mini-btn" data-action="rallyOfficerCorps">${t("Rally Officers (25)")}</button>
          <button type="button" class="so-mini-btn" data-action="transitionToCivilianRule">${t("Restore Civilian Rule")}</button>
        </div>
      </div>`);
  }

  if (family === "tribal") {
    const clan = rs.clanLoyalty ?? 64;
    const sed = rs.sedentarization ?? 22;
    blocks.push(/* html */ `
      <div class="so-pol-regime-card">
        ${renderMeter(t("Clan Confederation Loyalty"), clan, clan < 40 ? "#c9332b" : "#5b8c5a")}
        ${renderMeter(t("Sedentarization Progress"), sed, "#2b7a78")}
        <div class="so-actions-bar" style="margin-top:0.35em;justify-content:flex-start">
          <button type="button" class="so-mini-btn" data-action="holdKurultai">${t("Hold Kurultai (15)")}</button>
          <button type="button" class="so-mini-btn" data-action="advanceSedentarization">${t("Sedentarize (+20%)")}</button>
          <button type="button" class="so-mini-btn" data-action="completeSedentarization" data-target="monarchy">${t("Reform → Monarchy")}</button>
          <button type="button" class="so-mini-btn" data-action="completeSedentarization" data-target="republic">${t("Reform → Republic")}</button>
        </div>
      </div>`);
  }

  if (!blocks.length) return "";
  return /* html */ `
    <div class="so-panel">
      <div class="so-section-head">
        <h4>${t("Regime-Specific Governance Mechanics")}</h4>
        <span class="so-badge accent">${escapeHtml(snap.regimeLabel)}</span>
      </div>
      <div class="so-pol-regime-grid">${blocks.join("")}</div>
    </div>`;
}

function renderCabinetSection(d: StateDossier, snap: PoliticsSnapshot): string {
  const rows = snap.cabinet
    .map(m => {
      const roleDef = CABINET_ROLE_CATALOG[m.role];
      const estDef = ESTATE_CATALOG[m.estate];
      const stars = "★".repeat(m.skill) + "☆".repeat(Math.max(0, 5 - m.skill));
      const traitDef = m.trait ? MINISTER_TRAIT_CATALOG[m.trait] : undefined;
      const traitCls = traitDef?.tone === "pos" ? "accent" : traitDef?.tone === "neg" ? "warn" : "";
      const loyalty = Math.round(m.loyalty ?? 65);
      const loyCls = loyalty < 35 ? "warn" : loyalty >= 75 ? "accent" : "";
      const scandalBadge = m.scandalActive
        ? ` <span class="so-badge warn" data-tip="${t("Minister scandal adds +3% corruption and -4 Legitimacy until purged")}">${t("Scandal!")}</span>`
        : "";
      const estateOpts = ESTATE_IDS.map(
        eid =>
          `<option value="${eid}"${eid === m.estate ? " selected" : ""}>${escapeHtml(ESTATE_CATALOG[eid].shortLabel())}</option>`
      ).join("");

      return `<tr>
        <td><b>${escapeHtml(roleDef.label())}</b><div class="so-card-note">${escapeHtml(roleDef.effectSummary(m.skill))}</div></td>
        <td>
          ${escapeHtml(m.name)} <span class="so-muted">(${Math.floor(m.age)})</span>${scandalBadge}
          ${traitDef ? `<div><span class="so-badge ${traitCls}" data-tip="${escapeHtml(traitDef.description())}">${escapeHtml(traitDef.label())}</span></div>` : ""}
        </td>
        <td data-tip="${t("Minister competence scale (1–5)")}"><span class="so-badge accent">${stars}</span></td>
        <td class="right"><span class="so-badge ${loyCls}">${loyalty}%</span></td>
        <td>
          <select class="so-pol-cabinet-select" data-cabinet-role="${m.role}" data-tip="${t("Appoint minister from an Estate (+4 Clout, +6 Approval)")}" style="border-left: 3px solid ${estDef.color}">
            ${estateOpts}
          </select>
        </td>
        <td class="right" style="white-space:nowrap">
          <button type="button" class="so-mini-btn" data-action="dismissMinister" data-role="${m.role}">${t("Dismiss")}</button>
          <button type="button" class="so-mini-btn" data-action="purgeMinister" data-role="${m.role}">${t("Purge")}</button>
        </td>
      </tr>`;
    })
    .join("");

  const regions = d.state.politics?.macroRegions ?? [];
  const promoteRow = regions.length
    ? `<div class="so-actions-bar" style="margin-top:0.45em;justify-content:flex-start;flex-wrap:wrap">
        <span class="so-muted">${t("Promote Regional Governor:")}</span>
        <select class="so-pol-cabinet-select" data-promote-gov-region>
          ${regions
            .map(
              r =>
                `<option value="${escapeHtml(r.id)}">${escapeHtml(r.governor.name)} (${escapeHtml(r.name)}, ${Math.round(r.governor.loyalty)}%)</option>`
            )
            .join("")}
        </select>
        <select class="so-pol-cabinet-select" data-promote-gov-role>
          ${CABINET_ROLE_IDS.map(rid => `<option value="${rid}">${escapeHtml(CABINET_ROLE_CATALOG[rid].label())}</option>`).join("")}
        </select>
        <button type="button" class="so-mini-btn" data-action="promoteGovernorToCabinet">${t("Promote Governor")}</button>
      </div>`
    : "";

  return /* html */ `
    <div class="so-panel">
      <div class="so-section-head">
        <h4>${t("Cabinet & Key Ministers")}</h4>
        <span class="so-muted">${t("Traits, loyalty & scandals shape state output and reforms")}</span>
      </div>
      <div class="so-table-wrap">
        <table class="so-table">
          <thead><tr>
            <th>${t("Office")}</th>
            <th>${t("Minister & Trait")}</th>
            <th>${t("Skill")}</th>
            <th class="right">${t("Loyalty")}</th>
            <th>${t("Estate")}</th>
            <th class="right">${t("Actions")}</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      ${promoteRow}
    </div>`;
}

function renderInstitutionsSection(d: StateDossier, snap: PoliticsSnapshot): string {
  const mode = Politics.getEditMode();
  const cards = INSTITUTION_IDS.map(id => {
    const def = INSTITUTION_CATALOG[id];
    const tier = snap.institutions[id] ?? 0;
    const cost = getInstitutionUpgradeCost(d.state, id);
    const btnHtml =
      cost !== null
        ? `<button type="button" class="so-mini-btn" data-action="upgradeInstitution" data-inst="${id}">${
            mode === "instant" ? t("Expand → Tier {{n}}", { n: tier + 1 }) : t("Fund ({{cost}})", { cost })
          }</button>`
        : `<span class="so-badge accent">${t("Max Tier")}</span>`;

    return `<div class="so-pol-inst-card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:0.3em">
        <b>${escapeHtml(def.label())}</b>
        <span class="so-badge">T${tier}/${MAX_INSTITUTION_TIER}</span>
      </div>
      <div class="so-card-note">${escapeHtml(def.effectPerTier())}</div>
      <div style="margin-top:0.35em">${btnHtml}</div>
    </div>`;
  }).join("");

  return /* html */ `
    <div class="so-panel">
      <div class="so-section-head">
        <h4>${t("State Institutions & Administrative Expansion")}</h4>
        <span class="so-badge">${t("Court Upkeep")}: +${rn(snap.institutionMods.courtCostAdd * 100)}%</span>
      </div>
      <div class="so-pol-inst-grid">${cards}</div>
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

  const rowCounts = [12, 16, 20, 24, 28];
  const radii = [42, 55, 68, 81, 94];
  const seats: { x: number; y: number; angle: number }[] = [];
  for (let r = 0; r < rowCounts.length; r++) {
    const count = rowCounts[r];
    const radius = radii[r];
    for (let k = 0; k < count; k++) {
      const frac = count > 1 ? k / (count - 1) : 0.5;
      const angle = Math.PI * (1 - frac);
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
  const draftPrivSet = new Set(draftPrivs);
  const estateRows = viewSnap.estates
    .map(est => {
      const estPrivs = getEstatePrivileges(est.id);
      const activeForEst = estPrivs.filter(p => draftPrivSet.has(p.id));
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
      const hay = `${est.label} ${estPrivs.map(p => p.label()).join(" ")} ${est.drivers.join(" ")}`.toLowerCase();
      const hidden = q && !hay.includes(q) ? " hidden" : "";

      const privToggles = estPrivs
        .map(p => {
          const checked = draftPrivSet.has(p.id);
          return `<label class="so-pol-priv-toggle" data-tip="${escapeHtml(p.description())}">
            <input type="checkbox" data-politics-privilege="${p.id}"${checked ? " checked" : ""} />
            <span>${escapeHtml(p.label())}</span>
          </label>`;
        })
        .join("");

      return `<tr data-search="${escapeHtml(hay)}"${hidden}>
        <td data-sort-val="${escapeHtml(est.label)}">
          <span class="so-swatch" style="background:${est.color}"></span><b>${escapeHtml(est.label)}</b>
          <div class="so-card-note">${activeForEst.length}/${MAX_PRIVILEGES_PER_ESTATE} ${t("charters")}</div>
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
        <td data-sort-val="${activeForEst.length}">
          <div class="so-pol-priv-list">${privToggles}</div>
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

    ${renderLeadershipSection(d, viewSnap)}

    ${renderRegimeMechanicsSection(viewSnap)}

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

    ${renderCabinetSection(d, viewSnap)}

    ${renderInstitutionsSection(d, viewSnap)}

    ${renderUnrestSection(viewSnap, filterQuery)}

    <div class="so-section" data-filter-group="politics" data-filter-id="politics-estates">
      <div class="so-section-head">
        <h4>${t("Economic Estates & Privileges")}</h4>
        <span class="so-badge">${draftPrivs.length} / ${MAX_TOTAL_PRIVILEGES} ${t("Active Privileges")}</span>
      </div>
      <div class="so-table-wrap">
        <table class="so-table" data-sort-table="politics-estates">
          <thead><tr>
            <th>${t("Estate")}</th>
            <th>${t("Clout")}</th>
            <th class="right">${t("Approval")}</th>
            <th>${t("Key Drivers")}</th>
            <th>${t("Available Privileges (Max {{n}}/estate)", { n: MAX_PRIVILEGES_PER_ESTATE })}</th>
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
        <div class="so-kv"><span>${t("State Institutions")}</span><b>${viewSnap.legitimacy.institutionBonus >= 0 ? "+" : ""}${viewSnap.legitimacy.institutionBonus}</b></div>
        <div class="so-kv"><span>${t("Regime Mechanics")}</span><b>${viewSnap.legitimacy.regimeMechanicsBonus >= 0 ? "+" : ""}${viewSnap.legitimacy.regimeMechanicsBonus}</b></div>
        ${viewSnap.legitimacy.religionBonus ? `<div class="so-kv"><span>${t("Faith & Doctrines")}</span><b>${viewSnap.legitimacy.religionBonus >= 0 ? "+" : ""}${viewSnap.legitimacy.religionBonus}</b></div>` : ""}
        <div class="so-kv"><span>${t("Regency / Succession Crisis")}</span><b>-${viewSnap.legitimacy.crisisPenalty}</b></div>
        <div class="so-kv"><span>${t("Transition Penalty")}</span><b>-${viewSnap.legitimacy.reformPenalty}</b></div>
        <div class="so-kv total"><span>${t("Total Legitimacy")}</span><b>${viewSnap.legitimacy.total}/100 (${escapeHtml(viewSnap.legitimacy.label)})</b></div>
      </div>
      <div class="so-panel">
        <div class="so-section-head"><h4>${t("Governance & Administrative Metrics")}</h4></div>
        <div class="so-kv"><span>${t("Admin Capacity vs. Sprawl")}</span><b>${viewSnap.admin.capacity} / ${viewSnap.admin.sprawl} (${viewSnap.admin.ratio}×)</b></div>
        <div class="so-kv"><span>${t("Laws Admin Cap Bonus")}</span><b>${viewSnap.admin.lawCapBonus >= 0 ? "+" : ""}${viewSnap.admin.lawCapBonus}</b></div>
        <div class="so-kv"><span>${t("Institutions Admin Cap Bonus")}</span><b>+${viewSnap.institutionMods.adminCapMod}</b></div>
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
