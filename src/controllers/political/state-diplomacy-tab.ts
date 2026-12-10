import {
  CASUS_BELLI_CATALOG,
  CASUS_BELLI_KINDS,
  CRISIS_CATALOG,
  POWER_BLOC_CATALOG,
  POWER_BLOC_KINDS,
  RELATIONS,
  SUBJECT_TIER_IDS,
  SUBJECT_TIERS,
  TREATY_CATALOG,
  TREATY_KINDS
} from "@/data/diplomacy";
import { LAW_CATEGORIES } from "@/data/laws";
import { Diplomacy } from "@/model/political/diplomacy";
import { formatUnitCasualtiesBreakdown, formatWarCasualties, getWarCasualtyTotals } from "@/model/political/warfare";
import type { CasusBelliKind, CrisisHistoryEntry, PowerBlocKind, TreatyKind, WarHistoryEntry } from "@/types/diplomacy";
import type { LawCategoryId } from "@/types/laws";
import { t } from "@/utils/i18n";
import { rn, si } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";
import type { StateDiplomacyRow, StateDossier } from "./state-overview";

export type DiplomacyTabDeps = {
  activeRelationFilter: string;
  draftTargetId: number;
  draftTreatyKind: TreatyKind;
  draftBlocKind: PowerBlocKind;
  draftCbKind: CasusBelliKind;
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

function getStateColor(stateId: number): string {
  const s = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
  return s?.color || "#999";
}

function getProvinceDisplayName(provinceId: number): string {
  const p = typeof pack !== "undefined" ? pack.provinces?.[provinceId] : undefined;
  return p?.fullName || p?.name || `${t("Province")} ${provinceId}`;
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

  const partnerIsSubject = Boolean(Diplomacy.getOverlordId(targetId));
  const partnerOverlordId = Diplomacy.getOverlordId(targetId);
  const alreadySub = partnerOverlordId === d.stateId;
  const claimCheck = Diplomacy.canClaimSuccession(d.stateId, targetId);
  const partnerInfamy = pack.states?.[targetId]?.diplomacyMeta?.infamy ?? 0;
  const coalitionEligible = editMode === "sandbox" || partnerInfamy >= 45;
  const supportIndepDisabled = !partnerIsSubject || alreadySub || partnerOverlordId === d.stateId;
  const cbKind: CasusBelliKind = CASUS_BELLI_CATALOG[deps.draftCbKind] ? deps.draftCbKind : "conquest";
  const cbOptions = CASUS_BELLI_KINDS.map(k => {
    const def = CASUS_BELLI_CATALOG[k];
    return `<option value="${k}"${k === cbKind ? " selected" : ""}>${escapeHtml(def.label)}</option>`;
  }).join("");
  const alreadyAtWar = Diplomacy.areAtWar(d.stateId, targetId);
  const ideoWar = Diplomacy.getIdeologicalWarContext(d.stateId, targetId);
  const partnerUnknown =
    d.state.diplomacy?.[targetId] === "Unknown" || pack.states?.[targetId]?.diplomacy?.[d.stateId] === "Unknown";
  const aiWarsOn = Diplomacy.isAllowAiWars?.() ?? true;
  const borderChangesOn = Diplomacy.isAllowBorderChanges?.() ?? true;

  return /* html */ `
    <div class="so-section so-dip-desk">
      <div class="so-section-head">
        <h4>${t("Diplomatic Action Desk")}</h4>
        <div class="so-dip-head-right">
          <div class="so-dip-rules">
            <label class="so-dip-toggle" data-tip="${t("Allow AI realms to declare wars and spark crises during simulation ticks")}">
              <input type="checkbox" data-allow-ai-wars ${aiWarsOn ? "checked" : ""}/>
              <span>${t("Allow AI Wars")}</span>
            </label>
            <label class="so-dip-toggle" data-tip="${t("Allow victorious peace treaties to transfer occupied provinces across borders")}">
              <input type="checkbox" data-allow-border-changes ${borderChangesOn ? "checked" : ""}/>
              <span>${t("Allow Border Changes")}</span>
            </label>
          </div>
          <div class="so-subtabs">
            <button type="button" class="so-subtab ${editMode === "simulation" ? "active" : ""}" data-action="setDiplomacyEditMode" data-mode="simulation" data-tip="${t("Target state acceptance score governs treaty proposals")}">${t("Simulation Mode")}</button>
            <button type="button" class="so-subtab ${editMode === "sandbox" ? "active" : ""}" data-action="setDiplomacyEditMode" data-mode="sandbox" data-tip="${t("Worldbuilder sandbox mode: enact treaties directly by decree")}">${t("Instant Sandbox")}</button>
          </div>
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
      <div class="so-pol-preview-actions">
        ${
          partnerUnknown
            ? `<button type="button" class="so-mini-btn" data-action="establishContact" data-target-id="${targetId}" data-tip="${t("Dispatch envoys to establish formal diplomatic contact (Unknown → Neutral)")}">${t("Establish Contact")}</button>`
            : ""
        }
        <button type="button" class="so-mini-btn" data-action="subjugatePartner" data-target-id="${targetId}"${alreadySub ? " disabled" : ""} data-tip="${t("Make target realm a Vassal (governed by Simulation acceptance or Sandbox decree)")}">${alreadySub ? t("Already Subject") : t("Subjugate")}</button>
        <button type="button" class="so-mini-btn" data-action="claimThrone" data-target-id="${targetId}"${claimCheck.allowed ? "" : " disabled"} data-tip="${escapeHtml(claimCheck.reason || t("Press a dynastic claim on the target throne (+8 Infamy)"))}">${t("Claim Throne")}</button>
        ${
          partnerIsSubject && !alreadySub
            ? `<button type="button" class="so-mini-btn" data-action="supportIndependence" data-target-id="${targetId}"${supportIndepDisabled ? " disabled" : ""} data-tip="${t("Back this subject's independence (+15 Liberty Desire)")}">${t("Support Independence")}</button>`
            : ""
        }
        ${
          coalitionEligible
            ? `<button type="button" class="so-mini-btn" data-action="joinCoalition" data-target-id="${targetId}" data-tip="${t("Form or join an Anti-Hegemonic Coalition against this realm")}">${t("Coalition")}</button>`
            : ""
        }
        <span class="so-dip-war-bar">
          <select class="so-pol-cabinet-select" data-diplomacy-cb aria-label="${t("Casus Belli")}">${cbOptions}</select>
          <button type="button" class="so-mini-btn warn" data-action="declareWar" data-target-id="${targetId}" data-cb-kind="${cbKind}"${alreadyAtWar ? " disabled" : ""} data-tip="${t("Declare war against this realm using the chosen Casus Belli")}">${alreadyAtWar ? t("At War") : t("Declare War")}</button>
          <button type="button" class="so-mini-btn" data-action="sparkCrisis" data-target-id="${targetId}" data-tip="${t("Ignite an international crisis involving Great Powers")}">${t("Spark Crisis")}</button>
          ${ideoWar.motiveLabel ? `<span class="so-badge accent" data-tip="${t("Reduces Regime Change War infamy cost by 40%")}">${escapeHtml(ideoWar.motiveLabel)}</span>` : ""}
        </span>
      </div>
    </div>`;
}

function renderPowerBlocSection(d: StateDossier, deps: DiplomacyTabDeps): string {
  const snap = d.diplomacy.snapshot;
  const activeBloc = snap.bloc;
  const worldBlocs = Diplomacy.getPowerBlocs();
  const editMode = Diplomacy.getEditMode();

  const coalitionAlert = snap.coalitionsAgainstMe.length
    ? `<div class="so-pol-alert crisis">${t(
        "Anti-Hegemonic Coalition Alert: {{count}} coalition(s) mobilized against our realm ({{members}})",
        {
          count: snap.coalitionsAgainstMe.length,
          members: snap.coalitionsAgainstMe
            .flatMap(c => c.memberIds)
            .map(getStateDisplayName)
            .slice(0, 6)
            .join(", ")
        }
      )}</div>`
    : "";

  let blocBody = "";
  if (activeBloc) {
    const def = POWER_BLOC_CATALOG[activeBloc.kind];
    const isLeader = activeBloc.leaderId === d.stateId;
    const memberLinks = activeBloc.memberIds
      .map(
        mId =>
          `<button type="button" class="so-pill so-link-btn" data-action="inspectState" data-id="${mId}"><span class="so-swatch" style="background:${escapeHtml(getStateColor(mId))}"></span>${escapeHtml(getStateDisplayName(mId))}${mId === activeBloc.leaderId ? ` ★` : ""}</button>`
      )
      .join(" ");

    const ideoShift = Diplomacy.getPowerBlocIdeologyShift(activeBloc);
    blocBody = /* html */ `
      <div class="so-kv">
        <span>
          <span class="so-rel-badge" style="background:${def.badgeColor};color:#fff;border-color:${def.badgeColor}">${escapeHtml(def.label)}</span>
          <b>${escapeHtml(activeBloc.name)}</b>
          · ${t("Cohesion")}: <b>${activeBloc.cohesion}%</b> <span class="so-muted">(${t("Ideology")}: ${ideoShift >= 0 ? "+" : ""}${ideoShift}%)</span>
          ${activeBloc.targetStateId ? ` · ${t("Target")}: <b>${escapeHtml(getStateDisplayName(activeBloc.targetStateId))}</b>` : ""}
        </span>
        <span class="so-export-group">
          <button type="button" class="so-mini-btn" data-action="leavePowerBloc">${t("Leave Bloc")}</button>
          ${isLeader || editMode === "sandbox" ? `<button type="button" class="so-mini-btn" data-action="dissolvePowerBloc" data-bloc-id="${escapeHtml(activeBloc.id)}">${t("Dissolve")}</button>` : ""}
        </span>
      </div>
      <div class="so-tags">${memberLinks}</div>`;
  } else {
    const canFound = snap.isGreatPower || editMode === "sandbox";
    const kindOptions = POWER_BLOC_KINDS.filter(k => k !== "coalition")
      .map(
        k =>
          `<option value="${k}"${k === deps.draftBlocKind ? " selected" : ""}>${escapeHtml(POWER_BLOC_CATALOG[k].label)}</option>`
      )
      .join("");
    const joinableHtml = worldBlocs.length
      ? `<div class="so-tags">
          <span class="so-muted">${t("Join Existing Bloc")}:</span>
          ${worldBlocs
            .filter(b => b.kind !== "coalition" || b.targetStateId !== d.stateId)
            .slice(0, 6)
            .map(
              b =>
                `<button type="button" class="so-mini-btn" data-action="joinPowerBloc" data-bloc-id="${escapeHtml(b.id)}">${escapeHtml(b.name)} (${b.memberIds.length})</button>`
            )
            .join(" ")}
        </div>`
      : "";

    blocBody = /* html */ `
      <div class="so-dip-controls">
        <label class="so-pol-pillar">
          <span>${t("Bloc Name")}</span>
          <input type="text" data-bloc-name placeholder="${escapeHtml(`${d.state.name} ${POWER_BLOC_CATALOG[deps.draftBlocKind].suffix}`)}" />
        </label>
        <label class="so-pol-pillar">
          <span>${t("Bloc Doctrine")}</span>
          <select data-diplomacy-bloc-kind>${kindOptions}</select>
        </label>
        <div class="so-dip-submit">
          <button type="button" class="so-btn primary" data-action="createPowerBloc"${canFound ? "" : " disabled"} data-tip="${canFound ? t("Found a new multilateral Power Bloc") : t("Requires Great Power status in Simulation Mode (or Instant Sandbox)")}">${t("Found Bloc")}</button>
        </div>
      </div>
      ${joinableHtml}`;
  }

  return /* html */ `
    <div class="so-section">
      <div class="so-section-head">
        <h4>${t("Power Blocs & Anti-Hegemonic Coalitions")}</h4>
        <span class="so-count">${activeBloc ? escapeHtml(activeBloc.name) : t("Non-Aligned")}</span>
      </div>
      ${coalitionAlert}
      ${blocBody}
    </div>`;
}

function renderSubjectsAndClaimsSection(d: StateDossier): string {
  const snap = d.diplomacy.snapshot;
  const hasAny =
    snap.overlordId !== null ||
    snap.subjects.length > 0 ||
    snap.claimedTargets.length > 0 ||
    snap.claimantsOnMe.length > 0;
  if (!hasAny) return "";

  let overlordHtml = "";
  if (snap.overlordId && snap.subjectTier && snap.libertyDesire) {
    const def = SUBJECT_TIERS[snap.subjectTier];
    const lib = snap.libertyDesire;
    const tipText = lib.drivers.map(dr => `${dr.label}: ${formatSignedScore(dr.value)}`).join(" · ");
    const supportersHtml = (d.state.diplomacyMeta?.independenceSupporters ?? [])
      .filter(id => Boolean(pack.states?.[id] && !pack.states[id].removed))
      .map(id => `<span class="so-badge accent">${escapeHtml(getStateDisplayName(id))}</span>`)
      .join(" ");

    overlordHtml = /* html */ `
      <div class="so-kv">
        <span>
          ${t("Overlord")}: <button type="button" class="so-link-btn" data-action="inspectState" data-id="${snap.overlordId}"><b>${escapeHtml(getStateDisplayName(snap.overlordId))}</b></button>
          · <span class="so-badge accent">${escapeHtml(def.label)}</span>
          · ${t("Tribute")}: <b>${rn((d.state.diplomacyMeta?.tributeRate ?? def.tributeShare) * 100)}%</b>
        </span>
        <span class="so-export-group">
          ${
            snap.overlordIntegration
              ? `<span class="so-badge warn" data-tip="${escapeHtml(snap.overlordIntegration.pauseReason || t("Integration advances monthly until 100%, absorbing this realm into its overlord"))}">${t("Being Integrated")}: ${rn(snap.overlordIntegration.progress)}%</span>`
              : ""
          }
          <span class="so-badge ${lib.rebellious ? "warn" : ""}" data-tip="${escapeHtml(tipText)}">${t("Liberty Desire")}: ${lib.total}%</span>
          <button type="button" class="so-mini-btn" data-action="declareIndependence" data-id="${snap.overlordId}">${t("Declare Independence")}</button>
        </span>
      </div>
      ${supportersHtml ? `<div class="so-tags"><span class="so-muted">${t("Independence Supporters")}:</span> ${supportersHtml}</div>` : ""}`;
  }

  let subjectsTableHtml = "";
  if (snap.subjects.length) {
    const harmonizableCats: LawCategoryId[] = [
      "citizenship",
      "church_state",
      "labor_land",
      "taxation",
      "legal_system",
      "press_speech"
    ];
    const pressCatOpts = harmonizableCats
      .map(cat => `<option value="${cat}">${escapeHtml(LAW_CATEGORIES[cat].label)}</option>`)
      .join("");
    const rows = snap.subjects
      .map(sub => {
        const tierSelect = SUBJECT_TIER_IDS.map(
          tid =>
            `<option value="${tid}"${tid === sub.tier ? " selected" : ""}>${escapeHtml(SUBJECT_TIERS[tid].label)}</option>`
        ).join("");
        const supportersText = sub.supporters.length ? sub.supporters.map(getStateDisplayName).join(", ") : "—";
        const integ = sub.integration;
        const integHtml = integ
          ? `<span class="so-badge ${integ.paused ? "warn" : "accent"}" data-tip="${escapeHtml(integ.pauseReason || t("+{{rate}}%/mo toward full annexation into a new Macro-Region", { rate: integ.monthlyRate }))}">${integ.paused ? t("Paused") : t("Integrating")} ${rn(integ.progress)}%</span>
             <button type="button" class="so-mini-btn" data-action="cancelSubjectIntegration" data-id="${sub.stateId}">${t("Cancel")}</button>`
          : `<button type="button" class="so-mini-btn" data-action="startSubjectIntegration" data-id="${sub.stateId}" data-tip="${t("Begin multi-cycle annexation into your realm (requires Liberty Desire < 50% and Opinion >= +15 in Simulation Mode)")}">${t("Integrate")}</button>`;
        return `<tr>
          <td><button type="button" class="so-link-btn" data-action="inspectState" data-id="${sub.stateId}">${escapeHtml(sub.name)}</button></td>
          <td><select class="so-pol-cabinet-select" data-subject-tier data-subject-id="${sub.stateId}">${tierSelect}</select></td>
          <td class="right"><span class="so-badge ${sub.rebellious ? "warn" : ""}">${sub.libertyDesire}%</span></td>
          <td class="right">${rn(sub.tributeShare * 100)}%</td>
          <td>${escapeHtml(supportersText)}</td>
          <td class="right">
            <span class="so-export-group">
              ${integHtml}
              <select class="so-pol-cabinet-select" data-press-law-category data-subject-id="${sub.stateId}" aria-label="${t("Harmonize Statute")}">${pressCatOpts}</select>
              <button type="button" class="so-mini-btn" data-action="pressSubjectLaw" data-id="${sub.stateId}" data-tip="${t("Impose your state's statute onto this subject (-12 trust, +10 turmoil)")}">${t("Press Law")}</button>
              <button type="button" class="so-mini-btn" data-action="releaseSubject" data-id="${sub.stateId}">${t("Release")}</button>
            </span>
          </td>
        </tr>`;
      })
      .join("");

    subjectsTableHtml = /* html */ `
      <div class="so-table-wrap">
        <table class="so-table">
          <thead><tr>
            <th>${t("Subject Realm")}</th>
            <th>${t("Subject Tier")}</th>
            <th class="right">${t("Liberty Desire")}</th>
            <th class="right">${t("Tribute")}</th>
            <th>${t("Supporters")}</th>
            <th class="right">${t("Action")}</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  const claimsHtml =
    snap.claimedTargets.length || snap.claimantsOnMe.length
      ? `<div class="so-tags">
          ${
            snap.claimedTargets.length
              ? `<span class="so-muted">${t("Claimed Thrones")}:</span> ${snap.claimedTargets
                  .map(
                    id =>
                      `<button type="button" class="so-pill so-link-btn" data-action="inspectState" data-id="${id}">${escapeHtml(getStateDisplayName(id))}</button>`
                  )
                  .join(" ")}`
              : ""
          }
          ${
            snap.claimantsOnMe.length
              ? `<span class="so-muted">${t("Foreign Claimants")}:</span> ${snap.claimantsOnMe
                  .map(id => `<span class="so-badge warn">${escapeHtml(getStateDisplayName(id))}</span>`)
                  .join(" ")}`
              : ""
          }
        </div>`
      : "";

  return /* html */ `
    <div class="so-section">
      <div class="so-section-head">
        <h4>${t("Subjects, Overlordship & Dynastic Claims")}</h4>
        <span class="so-count">${snap.subjects.length} ${t("subjects")}</span>
      </div>
      ${overlordHtml}
      ${subjectsTableHtml}
      ${claimsHtml}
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

function renderSideCasualtiesSpan(units: number, personnel: number, byUnit: Record<string, number>): string {
  const exact = `${units.toLocaleString()} ${t("units")} / ${personnel.toLocaleString()} ${t("personnel")}`;
  const breakdown = formatUnitCasualtiesBreakdown(byUnit);
  const tipText = breakdown ? `${exact} (${breakdown})` : exact;
  return `<span class="so-muted" data-tip="${escapeHtml(tipText)}">${t("Casualties")}: ${escapeHtml(formatWarCasualties(units, personnel))}</span>`;
}

function renderActiveWarsSection(d: StateDossier): string {
  const wars = d.diplomacy.snapshot.activeWars;
  if (!wars.length) return "";

  const warCards = wars
    .map(war => {
      const cbDef = CASUS_BELLI_CATALOG[war.casusBelli] || CASUS_BELLI_CATALOG.conquest;
      const isAttacker = war.attackers.includes(d.stateId);
      const ws = Math.round(war.warscore);
      const myWs = isAttacker ? ws : -ws;
      const wsClass = myWs > 10 ? "pos" : myWs < -10 ? "neg" : "neutral";
      const fillPct = Math.min(100, Math.abs(ws));
      const fillLeft = ws >= 0 ? 50 : Math.max(0, 50 - fillPct / 2);
      const fillWidth = fillPct / 2;
      const casualties = getWarCasualtyTotals(war);
      const occEntries = Object.entries(war.occupiedProvinces);
      const occBadges = occEntries.length
        ? occEntries
            .map(([pidStr, occStateId]) => {
              const pid = Number(pidStr);
              return `<span class="so-pill"><span class="so-swatch" style="background:${escapeHtml(getStateColor(occStateId))}"></span>${escapeHtml(getProvinceDisplayName(pid))} (${escapeHtml(getStateDisplayName(occStateId))})</span>`;
            })
            .join(" ")
        : `<span class="so-muted">${t("No occupied provinces yet")}</span>`;

      const attackersHtml = war.attackers
        .map(
          sid =>
            `<button type="button" class="so-pill so-link-btn" data-action="inspectState" data-id="${sid}"><span class="so-swatch" style="background:${escapeHtml(getStateColor(sid))}"></span>${escapeHtml(getStateDisplayName(sid))}</button>`
        )
        .join(" ");
      const defendersHtml = war.defenders
        .map(
          sid =>
            `<button type="button" class="so-pill so-link-btn" data-action="inspectState" data-id="${sid}"><span class="so-swatch" style="background:${escapeHtml(getStateColor(sid))}"></span>${escapeHtml(getStateDisplayName(sid))}</button>`
        )
        .join(" ");

      return /* html */ `
        <div class="so-panel so-dip-war-card">
          <div class="so-section-head">
            <div>
              <span class="so-rel-badge" style="background:#b91c1c;color:#fff;border-color:#b91c1c">${escapeHtml(cbDef.label)}</span>
              <b>${escapeHtml(war.name)}</b>
              <span class="so-muted">· ${t("Started")} ${t("Cycle")} ${war.startedCycle}</span>
            </div>
            <span class="so-pol-delta ${wsClass}">${t("Warscore")}: ${formatSignedScore(myWs)}%</span>
          </div>
          <div class="so-dip-scorebar" aria-label="${t("Warscore Balance")}">
            <span class="so-dip-scorebar-mid"></span>
            <span class="so-dip-scorebar-fill ${ws >= 0 ? "att" : "def"}" style="left:${fillLeft}%;width:${fillWidth}%"></span>
          </div>
          <div class="so-kv"><span><b>${t("Attackers")}:</b> ${attackersHtml}</span>${renderSideCasualtiesSpan(casualties.attackerUnits, casualties.attackerPersonnel, casualties.attackerByUnit)}</div>
          <div class="so-kv"><span><b>${t("Defenders")}:</b> ${defendersHtml}</span>${renderSideCasualtiesSpan(casualties.defenderUnits, casualties.defenderPersonnel, casualties.defenderByUnit)}</div>
          <div class="so-tags"><span class="so-muted">${t("Occupied Provinces")}:</span> ${occBadges}</div>
          <div class="so-pol-preview-actions">
            <select class="so-pol-cabinet-select" data-peace-terms data-war-id="${escapeHtml(war.id)}" aria-label="${t("Peace Terms")}">
              <option value="victor_default">${t("Victor's Terms")}</option>
              <option value="white_peace">${t("White Peace")}</option>
              <option value="reparations">${t("War Reparations")}</option>
              <option value="ceding">${t("Cede Occupied Provinces")}</option>
              <option value="vassalize">${t("Enforce Subjugation")}</option>
            </select>
            <button type="button" class="so-btn primary" data-action="signPeace" data-war-id="${escapeHtml(war.id)}">${t("Sign Peace")}</button>
          </div>
        </div>`;
    })
    .join("");

  return /* html */ `
    <div class="so-section">
      <div class="so-section-head">
        <h4>${t("Active Wars & Peace Negotiation")}</h4>
        <span class="so-count">${wars.length}</span>
      </div>
      <div class="so-dip-scroll-list">${warCards}</div>
    </div>`;
}

function renderActiveCrisesSection(d: StateDossier): string {
  const crises = d.diplomacy.snapshot.activeCrises;
  if (!crises.length) return "";

  const cards = crises
    .map(crisis => {
      const def = CRISIS_CATALOG[crisis.kind];
      const tension = Math.max(0, Math.min(100, Math.round(crisis.tension)));
      const provText = crisis.targetProvinceId
        ? ` · ${escapeHtml(getProvinceDisplayName(crisis.targetProvinceId))}`
        : "";
      const aggrBackers = crisis.aggressorBackers
        .map(sid => `<span class="so-pill">${escapeHtml(getStateDisplayName(sid))}</span>`)
        .join(" ");
      const defBackers = crisis.defenderBackers
        .map(sid => `<span class="so-pill">${escapeHtml(getStateDisplayName(sid))}</span>`)
        .join(" ");

      return /* html */ `
        <div class="so-panel so-dip-war-card">
          <div class="so-section-head">
            <div>
              <span class="so-badge warn">${escapeHtml(def.label)}</span>
              <b>${escapeHtml(getStateDisplayName(crisis.aggressorId))} vs ${escapeHtml(getStateDisplayName(crisis.defenderId))}</b>${provText}
            </div>
            <span class="so-badge ${tension >= 75 ? "warn" : "accent"}">${t("Tension")}: ${tension}%</span>
          </div>
          <div class="so-dip-tension"><span class="so-dip-tension-fill" style="width:${tension}%"></span></div>
          <div class="so-kv"><span><b>${t("Aggressor Coalition")}:</b> ${aggrBackers}</span><span><b>${t("Defender Coalition")}:</b> ${defBackers}</span></div>
          <div class="so-pol-preview-actions">
            <button type="button" class="so-mini-btn" data-action="takeCrisisSide" data-crisis-id="${escapeHtml(crisis.id)}" data-side="aggressor">${t("Back Demand")}</button>
            <button type="button" class="so-mini-btn" data-action="takeCrisisSide" data-crisis-id="${escapeHtml(crisis.id)}" data-side="defender">${t("Back Defender")}</button>
            <button type="button" class="so-mini-btn" data-action="resolveCrisis" data-crisis-id="${escapeHtml(crisis.id)}" data-outcome="yield_demand">${t("Compromise")}</button>
            <button type="button" class="so-mini-btn" data-action="resolveCrisis" data-crisis-id="${escapeHtml(crisis.id)}" data-outcome="back_down">${t("Back Down")}</button>
            <button type="button" class="so-mini-btn warn" data-action="resolveCrisis" data-crisis-id="${escapeHtml(crisis.id)}" data-outcome="escalate_war">${t("Escalate War")}</button>
          </div>
        </div>`;
    })
    .join("");

  return /* html */ `
    <div class="so-section">
      <div class="so-section-head">
        <h4>${t("Great Power Crises & Congresses")}</h4>
        <span class="so-count">${crises.length}</span>
      </div>
      <div class="so-dip-scroll-list">${cards}</div>
    </div>`;
}

function renderCrisisHistorySection(d: StateDossier): string {
  const history = d.diplomacy.snapshot.crisisHistory;
  if (!history.length) return "";

  const cards = history
    .map((c: CrisisHistoryEntry) => {
      const def = CRISIS_CATALOG[c.kind];
      const role =
        c.aggressorId === d.stateId
          ? t("Aggressor")
          : c.defenderId === d.stateId
            ? t("Defender")
            : c.aggressorBackers.includes(d.stateId)
              ? t("Aggressor Backer")
              : c.defenderBackers.includes(d.stateId)
                ? t("Defender Backer")
                : t("Observer");
      const outcomeLabel =
        c.outcome === "yield_demand"
          ? t("Concession")
          : c.outcome === "back_down"
            ? t("Backed Down")
            : c.outcome === "escalate_war"
              ? t("Escalated to War")
              : t("Dissolved");
      const outCls = c.outcome === "escalate_war" ? "warn" : c.outcome === "yield_demand" ? "accent" : "";
      const conquestPill = c.conquest
        ? `<span class="so-badge ${c.conquest.toStateId === d.stateId ? "accent" : "warn"}">${escapeHtml(c.conquest.provinceName)}: ${escapeHtml(c.conquest.fromStateName)} → ${escapeHtml(c.conquest.toStateName)}</span>`
        : "";
      const aggrBackers = c.aggressorBackerNames.join(", ") || "—";
      const defBackers = c.defenderBackerNames.join(", ") || "—";

      return /* html */ `
        <div class="so-panel so-dip-war-card">
          <div class="so-section-head">
            <div>
              <span class="so-badge">${escapeHtml(def?.label || c.kind)}</span>
              <b>${escapeHtml(c.name)}</b>
              <span class="so-muted">· ${t("Cycle")} ${c.startedCycle}–${c.resolvedCycle} · ${escapeHtml(role)}</span>
            </div>
            <span class="so-badge ${outCls}">${escapeHtml(outcomeLabel)} · ${c.peakTension}%</span>
          </div>
          <div style="font-size:0.88em;margin-bottom:0.2em">${escapeHtml(c.summary)} ${conquestPill}</div>
          <div class="so-kv"><span class="so-muted"><b>${t("Aggressor")}:</b> ${escapeHtml(aggrBackers)}</span><span class="so-muted"><b>${t("Defender")}:</b> ${escapeHtml(defBackers)}</span></div>
        </div>`;
    })
    .join("");

  return /* html */ `
    <div class="so-section">
      <div class="so-section-head">
        <h4>${t("Great Power Congress & Crisis History")}</h4>
        <span class="so-count">${history.length}</span>
      </div>
      <div class="so-dip-scroll-list">${cards}</div>
    </div>`;
}

function renderWarHistorySection(d: StateDossier): string {
  const history = d.diplomacy.snapshot.warHistory;
  if (!history.length) return "";

  const cards = history
    .map((w: WarHistoryEntry) => {
      const cbDef = CASUS_BELLI_CATALOG[w.casusBelli] || CASUS_BELLI_CATALOG.conquest;
      const inAtt = w.attackers.includes(d.stateId);
      const isWhite = w.outcome === "white_peace";
      const won = !isWhite && ((w.outcome === "attackers" && inAtt) || (w.outcome === "defenders" && !inAtt));
      const outcomeLabel = isWhite ? t("White Peace") : won ? t("Victory") : t("Defeat");
      const outCls = isWhite ? "" : won ? "accent" : "warn";
      const gains = w.conquests.filter(c => c.toStateId === d.stateId).map(c => c.provinceName);
      const losses = w.conquests.filter(c => c.fromStateId === d.stateId).map(c => c.provinceName);
      const otherCessions = w.conquests
        .filter(c => c.toStateId !== d.stateId && c.fromStateId !== d.stateId)
        .map(c => `${c.provinceName} (${c.fromStateName} → ${c.toStateName})`);
      const conquestBadges = [
        ...gains.map(n => `<span class="so-badge accent">${t("Gained")}: ${escapeHtml(n)}</span>`),
        ...losses.map(n => `<span class="so-badge warn">${t("Lost")}: ${escapeHtml(n)}</span>`),
        ...otherCessions.map(n => `<span class="so-badge">${escapeHtml(n)}</span>`)
      ].join(" ");
      const termsText = w.termsSummary.filter(term => !term.startsWith(`${t("Ceded")} `)).join(", ");
      const casualties = getWarCasualtyTotals(w);

      return /* html */ `
        <div class="so-panel so-dip-war-card">
          <div class="so-section-head">
            <div>
              <span class="so-rel-badge" style="background:#64748b;color:#fff;border-color:#64748b">${escapeHtml(cbDef.label)}</span>
              <b>${escapeHtml(w.name)}</b>
              <span class="so-muted">· ${t("Cycle")} ${w.startedCycle}–${w.endedCycle}</span>
            </div>
            <span class="so-badge ${outCls}">${escapeHtml(outcomeLabel)} · ${t("Warscore")}: ${w.finalWarscore}%</span>
          </div>
          <div class="so-kv"><span><b>${t("Attackers")}:</b> ${escapeHtml(w.attackerNames.join(", "))}</span>${renderSideCasualtiesSpan(casualties.attackerUnits, casualties.attackerPersonnel, casualties.attackerByUnit)}</div>
          <div class="so-kv"><span><b>${t("Defenders")}:</b> ${escapeHtml(w.defenderNames.join(", "))}</span>${renderSideCasualtiesSpan(casualties.defenderUnits, casualties.defenderPersonnel, casualties.defenderByUnit)}</div>
          ${conquestBadges || termsText ? `<div class="so-tags">${conquestBadges} ${termsText ? `<span class="so-muted">${t("Terms")}: ${escapeHtml(termsText)}</span>` : ""}</div>` : ""}
        </div>`;
    })
    .join("");

  return /* html */ `
    <div class="so-section">
      <div class="so-section-head">
        <h4>${t("War & Conquest History")}</h4>
        <span class="so-count">${history.length}</span>
      </div>
      <div class="so-dip-scroll-list">${cards}</div>
    </div>`;
}

function renderDiplomacyChronicle(d: StateDossier): string {
  const entries = d.diplomacy.log.slice(0, 20);
  if (!entries.length) return "";
  return /* html */ `
    <div class="so-panel">
      <div class="so-section-head"><h4>${t("Recent Diplomatic Chronicle")}</h4></div>
      <div class="so-dip-scroll-list">
        ${entries
          .map(
            ev =>
              `<div class="so-kv"><span><b>[${t("Cycle")} ${ev.cycle}]</b> ${escapeHtml(ev.summary)}</span><span class="so-muted">${escapeHtml(ev.kind.replace(/_/g, " "))}</span></div>`
          )
          .join("")}
      </div>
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
  const blocVal = snap.bloc ? escapeHtml(POWER_BLOC_CATALOG[snap.bloc.kind].shortLabel) : t("Independent");
  const blocNote = snap.bloc
    ? `${escapeHtml(snap.bloc.name)} · ${snap.diplomaticSlotsUsed}/${snap.diplomaticSlotsMax} ${t("slots")}`
    : `${snap.diplomaticSlotsUsed}/${snap.diplomaticSlotsMax} ${t("slots")} · ${snap.activeTreaties.length} ${t("treaties")}`;
  const subjectVal = snap.overlordId
    ? escapeHtml(SUBJECT_TIERS[snap.subjectTier ?? "vassal"].shortLabel)
    : `${snap.subjects.length}`;
  const subjectNote = snap.overlordId ? `${t("Liberty")}: ${snap.libertyDesire?.total ?? 0}%` : t("Active subjects");
  const threatBadge =
    snap.infamy >= 45 || snap.coalitionsAgainstMe.length > 0
      ? ` <span class="so-badge warn">${t("Coalition Risk")}</span>`
      : "";

  return /* html */ `
    <div class="so-cards">
      <div class="so-card"><div class="so-card-label">${t("Great Power Rank")}</div><div class="so-card-value">${gpLabel} ${gpBadge}</div><div class="so-card-note">${t("Power Score")}: ${rn(snap.greatPowerScore, 1)}/100</div></div>
      <div class="so-card"><div class="so-card-label">${t("Power Bloc & Slots")}</div><div class="so-card-value">${blocVal}</div><div class="so-card-note">${blocNote}</div></div>
      <div class="so-card"><div class="so-card-label">${snap.overlordId ? t("Subject Status") : t("Subjects")}</div><div class="so-card-value">${subjectVal}</div><div class="so-card-note">${subjectNote}</div></div>
      <div class="so-card"><div class="so-card-label">${t("Infamy & Exhaustion")}</div><div class="so-card-value">${rn(snap.infamy, 1)}${threatBadge}</div><div class="so-card-note">${t("War Exhaustion")}: ${rn(snap.warExhaustion, 1)}%</div></div>
    </div>

    ${renderActionDesk(d, deps)}
    ${renderActiveWarsSection(d)}
    ${renderWarHistorySection(d)}
    ${renderActiveCrisesSection(d)}
    ${renderCrisisHistorySection(d)}
    ${renderPowerBlocSection(d, deps)}
    ${renderSubjectsAndClaimsSection(d)}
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
