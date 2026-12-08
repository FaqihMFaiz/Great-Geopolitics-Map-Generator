import { getLawOption, LAW_CATEGORIES, LAW_CATEGORY_IDS, LAW_GROUPS } from "@/data/laws";
import { CABINET_ROLE_CATALOG, ESTATE_CATALOG } from "@/data/politics";
import { computeLawModifiers, getLawDoctrineSynergy } from "@/model/political/law-modifiers";
import { Laws } from "@/model/political/laws";
import { Politics } from "@/model/political/politics";
import type { ActiveLegislativeBill, LawCategoryId, LawOptionDef, LawReformDemand, LawStance } from "@/types/laws";
import type { Constitution, EstateMetrics, PoliticalEditMode } from "@/types/politics";
import { t } from "@/utils/i18n";
import { rn } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";
import type { StateDossier } from "./state-overview";

function formatSigned(val: number, unit = "", decimals = 0): string {
  const r = rn(val, decimals);
  return `${r > 0 ? "+" : ""}${r}${unit}`;
}

function renderDeltaPill(label: string, val: number, unit = "", invertGood = false, decimals = 0): string {
  const r = rn(val, decimals);
  if (r === 0) return "";
  const isGood = invertGood ? r < 0 : r > 0;
  const cls = isGood ? "pos" : "neg";
  return `<span class="so-pol-delta ${cls}">${escapeHtml(label)} ${formatSigned(r, unit, decimals)}</span>`;
}

function renderOptionEffects(opt: LawOptionDef): string {
  const pills: string[] = [];
  if (opt.legitimacyMod) pills.push(renderDeltaPill(t("Legitimacy"), opt.legitimacyMod));
  if (opt.adminCapMod) pills.push(renderDeltaPill(t("Admin Cap"), opt.adminCapMod));
  if (opt.taxEfficiencyMod) pills.push(renderDeltaPill(t("Tax Eff."), opt.taxEfficiencyMod * 100, "%"));
  if (opt.corruptionMod) pills.push(renderDeltaPill(t("Corruption"), opt.corruptionMod, "%", true));
  if (opt.unrestMod) pills.push(renderDeltaPill(t("Unrest"), opt.unrestMod, "", true));
  if (opt.courtCostMod) pills.push(renderDeltaPill(t("Court Cost"), opt.courtCostMod * 100, "%", true));
  if (opt.ruralOutputMod) pills.push(renderDeltaPill(t("Rural Out"), opt.ruralOutputMod * 100, "%"));
  if (opt.craftOutputMod) pills.push(renderDeltaPill(t("Craft Out"), opt.craftOutputMod * 100, "%"));
  if (opt.popGrowthMod) pills.push(renderDeltaPill(t("Pop Growth"), opt.popGrowthMod * 100, "%", false, 1));
  if (opt.devRateMod) pills.push(renderDeltaPill(t("Dev Rate"), opt.devRateMod * 100, "%"));
  if (opt.militaryUpkeepMod) pills.push(renderDeltaPill(t("Mil. Upkeep"), opt.militaryUpkeepMod * 100, "%", true));
  if (opt.militaryPowerMod) pills.push(renderDeltaPill(t("Mil. Power"), opt.militaryPowerMod * 100, "%"));
  if (opt.warExhaustionMod) pills.push(renderDeltaPill(t("War Exh."), opt.warExhaustionMod * 100, "%", true));
  return pills.length ? pills.join(" ") : `<span class="so-pol-delta neutral">${t("Baseline statute")}</span>`;
}

function stanceBadgeClass(stance: LawStance): string {
  if (stance === "support") return "pos";
  if (stance === "oppose") return "neg";
  return "neutral";
}

function stanceLabel(stance: LawStance): string {
  if (stance === "support") return t("Support");
  if (stance === "oppose") return t("Oppose");
  return t("Neutral");
}

function renderActiveBillPanel(
  stateId: number,
  bill: ActiveLegislativeBill,
  constitution: Constitution,
  estates: EstateMetrics[]
): string {
  const catDef = LAW_CATEGORIES[bill.category];
  const fromOpt = getLawOption(bill.category, bill.previousLawId);
  const toOpt = getLawOption(bill.category, bill.targetLawId);
  const evalRes = Laws.evaluateBill(stateId, bill.category, bill.targetLawId, estates);
  const minPush = evalRes.pushMinProgress ?? (constitution.legislature === "none" ? 0 : 35);
  const compromiseDisabled = bill.compromisesUsed >= 2 ? " disabled" : "";
  const pushDisabled = bill.progress < minPush ? " disabled" : "";

  const metaBadges: string[] = [];
  if (evalRes.parliamentWeighted) {
    metaBadges.push(
      evalRes.coalitionOpposes
        ? `<span class="so-badge warn">${t("Coalition Opposes (Snap Election Risk)")}</span>`
        : `<span class="so-badge accent">${t("Parliamentary Vote")}</span>`
    );
  }
  if (evalRes.ministerRole && evalRes.ministerBonus) {
    const rLabel = CABINET_ROLE_CATALOG[evalRes.ministerRole]?.label() || evalRes.ministerRole;
    metaBadges.push(renderDeltaPill(rLabel, evalRes.ministerBonus, "%"));
  }
  if (evalRes.rulerTraitBonus) {
    metaBadges.push(renderDeltaPill(t("Ruler"), evalRes.rulerTraitBonus, "%"));
  }
  if (evalRes.constitutionalNote) {
    metaBadges.push(
      `<span class="so-badge ${evalRes.constitutionalFriction && evalRes.constitutionalFriction > 0 ? "warn" : "accent"}">${escapeHtml(evalRes.constitutionalNote)}</span>`
    );
  }

  const stanceChips = evalRes.estateBreakdown
    .map(es => {
      const estDef = ESTATE_CATALOG[es.estateId];
      const color = estDef?.color || "#888888";
      const cls = stanceBadgeClass(es.stance);
      return `<span class="so-law-stance-chip ${cls}" data-tip="${escapeHtml(estDef?.label() || es.estateId)} (${es.clout}% ${t("clout")})">
        <span class="so-swatch" style="background:${escapeHtml(color)}"></span>
        ${escapeHtml(estDef?.shortLabel() || es.estateId)}: <b>${escapeHtml(stanceLabel(es.stance))}</b> (${es.clout}%)
      </span>`;
    })
    .join("");

  return /* html */ `
    <div class="so-panel so-law-bill-panel">
      <div class="so-section-head">
        <h4>${t("Active Legislative Bill")}: ${escapeHtml(catDef.label)}</h4>
        <span class="so-badge accent">${escapeHtml(fromOpt.shortLabel)} → ${escapeHtml(toOpt.shortLabel)}</span>
      </div>
      <div class="so-law-bill-meta">
        <span><b>${t("Enactment Progress")}:</b> ${bill.progress}% (+${evalRes.progressPerCycle}%/${t("cycle")})</span>
        <span><b>${t("Support")}:</b> <span class="so-law-pos">${bill.supportPct}%</span></span>
        <span><b>${t("Neutral")}:</b> ${bill.neutralPct}%</span>
        <span><b>${t("Oppose")}:</b> <span class="so-law-neg">${bill.opposePct}%</span></span>
        <span><b>${t("Stalls")}:</b> ${bill.stalls} / 3</span>
        <span><b>${t("Compromises")}:</b> ${bill.compromisesUsed} / 2</span>
      </div>
      <div class="so-law-progress-track" role="progressbar" aria-valuenow="${bill.progress}" aria-valuemin="0" aria-valuemax="100">
        <div class="so-law-progress-fill" style="width:${Math.max(0, Math.min(100, bill.progress))}%"></div>
      </div>
      <div class="so-law-bill-effects">${renderOptionEffects(toOpt)} ${metaBadges.join(" ")}</div>
      <div class="so-law-stances">${stanceChips}</div>
      <div class="so-law-bill-actions">
        <button type="button" data-action="lawBillAction" data-bill-action="compromise"${compromiseDisabled} data-tip="${t("Grant concessions (+24% progress, +4 reform turmoil, max 2 per bill)")}">
          ${t("Compromise (+24% Progress)")}
        </button>
        <button type="button" data-action="lawBillAction" data-bill-action="push"${pushDisabled} data-tip="${t("Enact immediately (+10 reform turmoil; requires {{min}}% progress)", { min: minPush })}">
          ${t("Push Through (Enact Now)")}
        </button>
        <button type="button" class="so-law-abandon-btn" data-action="lawBillAction" data-bill-action="abandon" data-tip="${t("Withdraw the bill from legislative debate")}">
          ${t("Abandon Bill")}
        </button>
      </div>
    </div>`;
}

function renderDemandsPanel(demands: LawReformDemand[], worldCycle: number): string {
  if (!demands.length) return "";
  const items = demands
    .map(dm => {
      const estDef = ESTATE_CATALOG[dm.estateId];
      const catDef = LAW_CATEGORIES[dm.category];
      const targetOpt = getLawOption(dm.category, dm.targetLawId);
      const suppressed = dm.suppressedUntilCycle !== undefined && dm.suppressedUntilCycle > worldCycle;
      const statusBadge = suppressed
        ? `<span class="so-badge">${t("Suppressed until Cycle {{c}}", { c: dm.suppressedUntilCycle })}</span>`
        : `<span class="so-badge warn">+${dm.unrestPenalty} ${t("Unrest")}</span>`;
      return `<div class="so-law-demand-row">
        <span>
          <span class="so-swatch" style="background:${escapeHtml(estDef?.color || "#888")}"></span>
          <b>${escapeHtml(estDef?.shortLabel() || dm.estateId)}</b> ${t("demands")} <b>${escapeHtml(targetOpt.label)}</b>
          <span class="so-muted">(${escapeHtml(catDef.label)})</span>
          ${statusBadge}
        </span>
        <span class="so-export-group">
          <button type="button" class="so-mini-btn" data-action="proposeLaw" data-category="${dm.category}" data-law-id="${dm.targetLawId}">${t("Propose Demand")}</button>
          <button type="button" class="so-mini-btn" data-action="suppressLawDemand" data-category="${dm.category}"${suppressed ? " disabled" : ""}>${t("Suppress")}</button>
        </span>
      </div>`;
    })
    .join("");
  return /* html */ `
    <div class="so-panel">
      <div class="so-section-head">
        <h4>${t("Political Reform Demands")}</h4>
        <span class="so-badge warn">${demands.length} ${t("active")}</span>
      </div>
      <div class="so-law-demands-list">${items}</div>
    </div>`;
}

function renderLawCategoryCard(
  stateId: number,
  categoryId: LawCategoryId,
  currentLawId: string,
  draftLawId: string,
  activeBill: ActiveLegislativeBill | null,
  editMode: PoliticalEditMode,
  estates: EstateMetrics[]
): string {
  const def = LAW_CATEGORIES[categoryId];
  const currentOpt = getLawOption(categoryId, currentLawId);
  const selectedId = draftLawId || currentLawId;
  const draftOpt = getLawOption(categoryId, selectedId);
  const hasChange = draftOpt.id !== currentOpt.id;
  const isThisBillActive = activeBill?.category === categoryId;

  const optionsHtml = def.options
    .map(
      opt =>
        `<option value="${opt.id}"${opt.id === selectedId ? " selected" : ""}>${escapeHtml(opt.label)}${opt.id === currentOpt.id ? ` (${t("Current")})` : ""}</option>`
    )
    .join("");

  let previewHtml = "";
  if (hasChange) {
    const evalRes = Laws.evaluateBill(stateId, categoryId, draftOpt.id, estates);
    const sameBillActive = editMode === "reform" && isThisBillActive && activeBill?.targetLawId === draftOpt.id;
    const blockedByRuler = editMode === "reform" && Boolean(evalRes.rulerBlocksReason);
    const btnDisabled = sameBillActive || blockedByRuler;
    const btnLabel =
      editMode === "instant"
        ? t("Enact Immediately")
        : blockedByRuler
          ? t("Blocked by Ruler")
          : sameBillActive
            ? t("Already In Debate")
            : activeBill
              ? t("Replace Active Bill")
              : t("Propose Bill");

    const stanceSummary = evalRes.estateBreakdown
      .filter(s => s.stance !== "neutral")
      .map(s => `${ESTATE_CATALOG[s.estateId]?.shortLabel() || s.estateId}: ${stanceLabel(s.stance)}`)
      .join(" · ");

    const extraNotes: string[] = [];
    if (evalRes.constitutionalNote) extraNotes.push(evalRes.constitutionalNote);
    if (evalRes.coalitionOpposes) extraNotes.push(t("Opposed by ruling parliamentary coalition"));
    if (evalRes.ministerRole && evalRes.ministerBonus) {
      const mLabel = CABINET_ROLE_CATALOG[evalRes.ministerRole]?.label() || evalRes.ministerRole;
      extraNotes.push(`${mLabel}: ${formatSigned(evalRes.ministerBonus, "%")}`);
    }
    const blockNotice = blockedByRuler
      ? `<div class="so-pol-alert warn">${escapeHtml(evalRes.rulerBlocksReason || "")}</div>`
      : extraNotes.length
        ? `<div class="so-card-note">${escapeHtml(extraNotes.join(" · "))}</div>`
        : "";

    previewHtml = /* html */ `
      <div class="so-law-preview">
        <div class="so-law-preview-desc">${escapeHtml(draftOpt.description)}</div>
        <div class="so-law-effects">${renderOptionEffects(draftOpt)}</div>
        ${blockNotice}
        <div class="so-law-preview-footer">
          <div class="so-law-preview-odds">
            <span>${t("Support")}: <b class="so-law-pos">${evalRes.supportPct}%</b></span>
            <span>${t("Oppose")}: <b class="so-law-neg">${evalRes.opposePct}%</b></span>
            ${stanceSummary ? `<span class="so-muted">${escapeHtml(stanceSummary)}</span>` : ""}
          </div>
          <button type="button" data-action="proposeLaw" data-category="${categoryId}" data-law-id="${draftOpt.id}"${btnDisabled ? " disabled" : ""}>
            ${btnLabel}
          </button>
        </div>
      </div>`;
  }

  return /* html */ `
    <div class="so-law-card${isThisBillActive ? " active-bill" : ""}">
      <div class="so-law-card-head">
        <div>
          <div class="so-law-card-title">${escapeHtml(def.label)}</div>
          <div class="so-card-note">${escapeHtml(def.description)}</div>
        </div>
        <span class="so-badge accent" data-tip="${escapeHtml(currentOpt.description)}">${escapeHtml(currentOpt.shortLabel)}</span>
      </div>
      <div class="so-law-effects">${renderOptionEffects(currentOpt)}</div>
      <div class="so-law-select-row">
        <label class="so-law-select-label">
          <span>${t("Draft / Enact")}</span>
          <select class="so-law-select" data-law-category="${categoryId}">${optionsHtml}</select>
        </label>
      </div>
      ${previewHtml}
    </div>`;
}

export function renderLawsTab(
  d: StateDossier,
  drafts: Partial<Record<LawCategoryId, string>>,
  editMode: PoliticalEditMode,
  exportButtonsHtml: string
): string {
  if (!d.state.politics?.constitution || !pack.states?.[0]?.politics) Politics.backfillDefaults();
  Laws.backfillState(d.state);
  const snap = Politics.analyze(d.stateId);
  const laws = d.state.politics!.laws!;
  const constitution = d.state.politics!.constitution;
  const activeBill = d.state.politics!.activeBill ?? null;
  const allowAi = Laws.isAllowAiLawReforms();
  const estates = snap?.estates ?? [];
  const mods = computeLawModifiers(d.state);

  const enactedCount = LAW_CATEGORY_IDS.filter(cat => Boolean(laws[cat])).length;
  const billValue = activeBill
    ? `${getLawOption(activeBill.category, activeBill.targetLawId).shortLabel} (${activeBill.progress}%)`
    : t("No Active Bill");
  const billNote = activeBill
    ? `${LAW_CATEGORIES[activeBill.category].label} · ${t("Support")} ${activeBill.supportPct}% · ${t("Stalls")} ${activeBill.stalls}/3`
    : t("Select any category option below to propose a new bill");

  const modeBarHtml = /* html */ `
    <div class="so-pol-modebar">
      <div class="so-pol-mode-group">
        <span class="so-pol-mode-label">${t("Legislative Mode")}:</span>
        <button type="button" class="${editMode === "reform" ? "active" : ""}" data-action="setPoliticalEditMode" data-mode="reform" data-tip="${t("Propose bills that pass through multi-cycle estate voting and negotiation")}">${t("Reform / Bill Mode")}</button>
        <button type="button" class="${editMode === "instant" ? "active" : ""}" data-action="setPoliticalEditMode" data-mode="instant" data-tip="${t("Enact any statute immediately without legislative debate")}">${t("Instant Sandbox")}</button>
      </div>
      <label class="so-law-ai-toggle" data-tip="${t("Allow AI-controlled states to propose and pass gradual statutory reforms over simulation cycles")}">
        <input type="checkbox" data-allow-ai-law-reforms${allowAi ? " checked" : ""} />
        <span>${t("Allow AI Law Reforms")}</span>
      </label>
      ${exportButtonsHtml}
    </div>`;

  const kpiHtml = /* html */ `
    <div class="so-cards">
      <div class="so-card">
        <div class="so-card-label">${t("Enacted Statutes")}</div>
        <div class="so-card-value">${enactedCount} / ${LAW_CATEGORY_IDS.length}</div>
        <div class="so-card-note">${LAW_GROUPS.length} ${t("statutory pillars")}</div>
      </div>
      <div class="so-card">
        <div class="so-card-label">${t("Legislative Status")}</div>
        <div class="so-card-value">${escapeHtml(billValue)}</div>
        <div class="so-card-note">${escapeHtml(billNote)}</div>
      </div>
      <div class="so-card">
        <div class="so-card-label">${t("Fiscal & Economy Impact")}</div>
        <div class="so-card-value">${t("Tax")} ${formatSigned(mods.taxEfficiencyMod * 100, "%")} · ${t("Cap")} ${formatSigned(mods.adminCapMod)}</div>
        <div class="so-card-note">${t("Rural")} ${formatSigned(mods.ruralOutputMod * 100, "%")} · ${t("Craft")} ${formatSigned(mods.craftOutputMod * 100, "%")} · ${t("Dev")} ${formatSigned(mods.devRateMod * 100, "%")}</div>
      </div>
      <div class="so-card">
        <div class="so-card-label">${t("Order & Military Impact")}</div>
        <div class="so-card-value">${t("Unrest")} ${formatSigned(mods.unrestMod)} · ${t("Mil")} ${formatSigned(mods.militaryPowerMod * 100, "%")}</div>
        <div class="so-card-note">${t("Graft")} ${formatSigned(mods.corruptionMod, "%")} · ${t("Upkeep")} ${formatSigned(mods.militaryUpkeepMod * 100, "%")} · ${t("Exh")} ${formatSigned(mods.warExhaustionMod * 100, "%")}</div>
      </div>
    </div>`;

  const demands = d.state.politics!.lawDemands ?? [];
  const worldCycle = pack.states?.[0]?.economy?.simCycle ?? pack.states?.[0]?.worldDiplomacy?.cycle ?? 0;
  const docSynergy = getLawDoctrineSynergy(d.state.economy?.doctrine, laws);

  const synergyHtml =
    docSynergy.warnings.length || docSynergy.bonuses.length
      ? `<div class="so-panel">
          <div class="so-section-head">
            <h4>${t("Economic Doctrine Alignment")}</h4>
            <span class="so-pol-delta ${docSynergy.efficiencyMod >= 0 ? "pos" : "neg"}">${t("Tax Eff.")} ${formatSigned(docSynergy.efficiencyMod * 100, "%", 1)}</span>
          </div>
          <div class="so-law-effects">
            ${docSynergy.bonuses.map(b => `<span class="so-pol-delta pos">${escapeHtml(b)}</span>`).join(" ")}
            ${docSynergy.warnings.map(w => `<span class="so-pol-delta neg">${escapeHtml(w)}</span>`).join(" ")}
          </div>
        </div>`
      : "";

  const demandsHtml = renderDemandsPanel(demands, worldCycle);
  const billPanelHtml = activeBill ? renderActiveBillPanel(d.stateId, activeBill, constitution, estates) : "";

  const groupsHtml = LAW_GROUPS.map(group => {
    const cards = group.categories
      .map(catId =>
        renderLawCategoryCard(
          d.stateId,
          catId,
          laws[catId],
          drafts[catId] ?? laws[catId],
          activeBill,
          editMode,
          estates
        )
      )
      .join("");
    return /* html */ `
      <div class="so-panel">
        <div class="so-section-head">
          <h4>${escapeHtml(group.label())}</h4>
          <span class="so-muted">${group.categories.length} ${t("statutes")}</span>
        </div>
        <div class="so-law-grid">${cards}</div>
      </div>`;
  }).join("");

  return `${modeBarHtml}${kpiHtml}${demandsHtml}${synergyHtml}${billPanelHtml}${groupsHtml}`;
}
